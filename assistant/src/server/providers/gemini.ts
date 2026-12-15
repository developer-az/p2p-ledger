import { GoogleGenAI, type Content, type GenerateContentConfig } from '@google/genai';
import { geminiMinIntervalMs, isCoolingDown, isLongQuotaWait, isModelMissing, modelScope, noteFailure, paceDelayMs, retryableStatus, retryDelayMs } from './retry.js';
import { attemptTimeoutMs, canRetryAfter, deadlineError, timedExecute, type AgentRequest, type AgentResult, type LlmProvider, type ToolCallRecord } from './types.js';

const GEMINI_TIMEOUT_MS = 45_000;

/** Google keeps this alias pointed at a current flash-lite model, so retired ids can fall back to it. */
const GEMINI_LATEST_FLASH_LITE = 'gemini-flash-lite-latest';

/**
 * Separate free-tier RPM/RPD buckets. On 429, move to the next one once
 * instead of calling the exhausted model again.
 */
const GEMINI_FREE_BUCKETS = ['gemini-2.5-flash-lite', 'gemini-2.5-flash', GEMINI_LATEST_FLASH_LITE] as const;

function nextFreeBucket(current: string): string | undefined {
  const index = GEMINI_FREE_BUCKETS.indexOf(current as (typeof GEMINI_FREE_BUCKETS)[number]);
  const start = index === -1 ? 0 : index + 1;
  for (const candidate of GEMINI_FREE_BUCKETS.slice(start)) {
    if (!isCoolingDown(modelScope('gemini', candidate))) return candidate;
  }
  return undefined;
}

export class GeminiProvider implements LlmProvider {
  readonly name = 'gemini';
  /** The configured model id; it does not change after an alias switch. */
  readonly model: string;
  /** The model id that produced the last answer. */
  lastModel: string;
  private activeModel: string;
  private readonly ai: GoogleGenAI;
  private lastCallAt = 0;

  constructor(apiKey: string, model = 'gemini-2.5-flash-lite') {
    this.ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: GEMINI_TIMEOUT_MS } });
    this.model = model;
    this.activeModel = model;
    this.lastModel = model;
  }

  async run(req: AgentRequest): Promise<AgentResult> {
    const contents: Content[] = req.messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.text }],
    }));
    const config = {
      systemInstruction: req.system,
      temperature: 0,
      tools: [{
        functionDeclarations: req.tools.map((t) => ({
          name: t.name, description: t.description, parametersJsonSchema: t.parameters,
        })),
      }],
    };
    const calls: ToolCallRecord[] = [];

    for (let step = 0; step < req.maxSteps; step++) {
      const res = await this.generate(contents, config, req.deadlineAt);
      const functionCalls = res.functionCalls ?? [];
      if (functionCalls.length === 0) {
        return { answer: res.text ?? '', toolCalls: calls, truncated: false };
      }
      // Echo the model turn back unchanged (it may carry thought signatures), then answer every call.
      const modelTurn = res.candidates?.[0]?.content;
      if (modelTurn) contents.push(modelTurn);
      const results = await Promise.all(functionCalls.map(async (fc) => {
        const output = await timedExecute(req, calls, fc.name ?? '', fc.args ?? {});
        const functionResponse: { id?: string; name?: string; response: { output: unknown } } = {
          name: fc.name,
          response: { output },
        };
        // The SDK rejects an explicit id when the call did not carry one.
        if (typeof fc.id === 'string' && fc.id.length > 0) functionResponse.id = fc.id;
        return { functionResponse };
      }));
      contents.push({ role: 'user', parts: results });
    }
    return { answer: '', toolCalls: calls, truncated: true };
  }

  /**
   * 429 advances once to the next free-tier bucket. Other transient errors still
   * retry the same model. CI sets GEMINI_MIN_INTERVAL_MS so the eval stays under
   * the 5 requests/minute cap instead of tripping it.
   */
  private async generate(contents: Content[], config: GenerateContentConfig, deadlineAt?: number) {
    const minInterval = geminiMinIntervalMs();
    for (let attempt = 1; ; attempt++) {
      if (isCoolingDown(modelScope('gemini', this.activeModel))) {
        const open = nextFreeBucket(this.activeModel);
        if (!open) throw Object.assign(new Error('Gemini free-tier models are cooling down'), { status: 429 });
        this.activeModel = open;
      }
      const gap = paceDelayMs(this.lastCallAt, Date.now(), minInterval);
      if (!canRetryAfter(deadlineAt, gap)) throw deadlineError();
      if (gap > 0) await new Promise((resolve) => setTimeout(resolve, gap));
      const timeoutMs = attemptTimeoutMs(deadlineAt, GEMINI_TIMEOUT_MS);
      this.lastCallAt = Date.now();
      try {
        const res = await this.ai.models.generateContent({
          model: this.activeModel, contents,
          config: { ...config, httpOptions: { timeout: timeoutMs }, abortSignal: AbortSignal.timeout(timeoutMs) },
        });
        if (deadlineAt !== undefined && Date.now() >= deadlineAt) throw deadlineError();
        this.lastModel = this.activeModel;
        return res;
      } catch (error) {
        if (deadlineAt !== undefined && Date.now() >= deadlineAt) throw deadlineError();
        if ((error as { name?: string }).name === 'AbortError' || (error as { name?: string }).name === 'TimeoutError') {
          throw Object.assign(new Error(`Gemini timeout after ${timeoutMs}ms`), { status: 504 });
        }
        // A retired model id answers 404/NOT_FOUND; the alias is the only slug Google keeps current.
        if (isModelMissing(error) && this.activeModel !== GEMINI_LATEST_FLASH_LITE) {
          if (!canRetryAfter(deadlineAt, 0)) throw error;
          this.activeModel = GEMINI_LATEST_FLASH_LITE;
          continue;
        }
        const status = retryableStatus(error);
        // 429: the bucket is empty. The next family has its own quota; calling this one again does not.
        if (status === 429 || isLongQuotaWait(error)) {
          noteFailure(modelScope('gemini', this.activeModel), error);
          const next = nextFreeBucket(this.activeModel);
          if (!next || !canRetryAfter(deadlineAt, 0)) throw error;
          this.activeModel = next;
          continue;
        }
        const budget = status === 503 || status === 504 ? 4 : 2;
        if (attempt >= budget || status === undefined) throw error;
        const delay = retryDelayMs(error, attempt, 20_000);
        if (!canRetryAfter(deadlineAt, delay)) throw error;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
}

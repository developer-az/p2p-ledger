/**
 * One probe per configured Gemini or OpenRouter key. No retries, no candidate walks.
 * Tests must not import this file.
 *
 *   npm run check:llm
 */
import { DEFAULT_OPENROUTER_MODEL, normalizeOpenRouterModel } from '../src/server/providers/openrouter-models.js';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const GEMINI_DEFAULT_MODEL = 'gemini-2.5-flash-lite';
const PROBE_TIMEOUT_MS = 20_000;

interface ProbeLine {
  provider: string;
  status: string;
  model: string;
  tool: 'pass' | 'fail' | 'n/a';
  hint: string;
}

function geminiModel(env: NodeJS.ProcessEnv): string {
  const raw = env.LLM_MODEL?.trim();
  if (!raw || raw.includes('/')) return GEMINI_DEFAULT_MODEL;
  return raw;
}

function hintFor(status: number, body: string): string {
  if (status === 401) return 'The API key was rejected. Check the key for extra quotes or spaces.';
  if (status === 402) return 'This account or model needs credits. Use openrouter/free or a :free slug.';
  if (status === 403) return 'The key cannot call this model. Check project access.';
  if (status === 404) return 'That model slug was not found. Pick a current free tool-capable model.';
  if (status === 429) return 'Rate limit or daily quota. Wait, or switch Gemini to the next free bucket.';
  if (status === 400 && /tool|function|schema|additionalProperties/i.test(body)) {
    return 'The model rejected tools. Use a tool-capable free model.';
  }
  if (status === 400) return 'The provider rejected the probe. Read the status line and fix the model slug.';
  if (status >= 500) return 'The provider failed. This probe does not retry.';
  return 'The probe did not succeed.';
}

function printLine(line: ProbeLine): void {
  console.log(`${line.provider}\tstatus=${line.status}\tmodel=${line.model}\ttool=${line.tool}`);
  console.log(`  hint: ${line.hint}`);
}

function redact(text: string, secret: string): string {
  if (!secret) return text;
  return text.split(secret).join('[redacted]');
}

async function probeGemini(key: string, model: string): Promise<ProbeLine> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'Call the ping tool.' }] }],
        tools: [{
          functionDeclarations: [{
            name: 'ping',
            description: 'Signal that the tool channel works.',
            parameters: { type: 'object', properties: {} },
          }],
        }],
        generationConfig: { temperature: 0, maxOutputTokens: 64 },
      }),
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
  } catch (error) {
    const message = redact(error instanceof Error ? error.message : String(error), key);
    return { provider: 'gemini', status: 'network', model, tool: 'fail', hint: `The probe did not reach Gemini. ${message}` };
  }
  const body = redact(await res.text(), key);
  if (!res.ok) {
    return { provider: 'gemini', status: String(res.status), model, tool: 'fail', hint: hintFor(res.status, body) };
  }
  let tool: 'pass' | 'fail' = 'fail';
  try {
    const parsed = JSON.parse(body) as {
      candidates?: { content?: { parts?: { functionCall?: { name?: string } }[] } }[];
    };
    const parts = parsed.candidates?.[0]?.content?.parts ?? [];
    tool = parts.some((part) => part.functionCall?.name === 'ping') ? 'pass' : 'fail';
  } catch {
    tool = 'fail';
  }
  return {
    provider: 'gemini',
    status: String(res.status),
    model,
    tool,
    hint: tool === 'pass' ? 'Tool call succeeded.' : 'Gemini answered without calling ping. The model may not support tools.',
  };
}

async function probeOpenRouter(key: string, model: string): Promise<ProbeLine> {
  let res: Response;
  try {
    res = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 64,
        messages: [{ role: 'user', content: 'Call the ping tool.' }],
        tools: [{
          type: 'function',
          function: {
            name: 'ping',
            description: 'Signal that the tool channel works.',
            parameters: { type: 'object', properties: {} },
          },
        }],
      }),
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
  } catch (error) {
    const message = redact(error instanceof Error ? error.message : String(error), key);
    return { provider: 'openrouter', status: 'network', model, tool: 'fail', hint: `The probe did not reach OpenRouter. ${message}` };
  }
  const body = redact(await res.text(), key);
  if (!res.ok) {
    return { provider: 'openrouter', status: String(res.status), model, tool: 'fail', hint: hintFor(res.status, body) };
  }
  let tool: 'pass' | 'fail' = 'fail';
  try {
    const parsed = JSON.parse(body) as {
      choices?: { message?: { tool_calls?: { function?: { name?: string } }[] } }[];
    };
    const calls = parsed.choices?.[0]?.message?.tool_calls ?? [];
    tool = calls.some((call) => call.function?.name === 'ping') ? 'pass' : 'fail';
  } catch {
    tool = 'fail';
  }
  return {
    provider: 'openrouter',
    status: String(res.status),
    model,
    tool,
    hint: tool === 'pass' ? 'Tool call succeeded.' : 'OpenRouter answered without calling ping. Pick a tool-capable :free model.',
  };
}

async function main(): Promise<void> {
  const env = process.env;
  const geminiKey = env.GEMINI_API_KEY?.trim() ?? '';
  const openRouterKey = env.OPENROUTER_API_KEY?.trim() ?? '';
  const lines: ProbeLine[] = [];

  if (!geminiKey) {
    lines.push({
      provider: 'gemini',
      status: 'skipped',
      model: geminiModel(env),
      tool: 'n/a',
      hint: 'Set GEMINI_API_KEY to probe Gemini.',
    });
  } else {
    lines.push(await probeGemini(geminiKey, geminiModel(env)));
  }

  const openRouterModel = normalizeOpenRouterModel(env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL);
  if (!openRouterKey) {
    lines.push({
      provider: 'openrouter',
      status: 'skipped',
      model: openRouterModel,
      tool: 'n/a',
      hint: 'Set OPENROUTER_API_KEY to probe OpenRouter. Defaults are openrouter/free and :free slugs.',
    });
  } else {
    lines.push(await probeOpenRouter(openRouterKey, openRouterModel));
  }

  for (const line of lines) printLine(line);
  const failed = lines.some((line) => line.status !== 'skipped' && (line.tool !== 'pass' || line.status.startsWith('4') || line.status.startsWith('5') || line.status === 'network'));
  if (failed) process.exitCode = 1;
}

await main();

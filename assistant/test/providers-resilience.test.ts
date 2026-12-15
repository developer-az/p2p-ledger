import { afterEach, describe, expect, it, vi } from 'vitest';
import { FallbackChainProvider } from '../src/server/providers/fallback-chain.js';
import { GeminiProvider } from '../src/server/providers/gemini.js';
import { OpenRouterProvider } from '../src/server/providers/openrouter.js';
import { DEFAULT_OPENROUTER_MODEL, OPENROUTER_FALLBACK_MODELS, openRouterModelCandidates } from '../src/server/providers/openrouter-models.js';
import {
  COOLDOWN_QUOTA_MS,
  COOLDOWN_RPM_MS,
  isCoolingDown,
  isProviderUnavailable,
  modelScope,
  noteFailure,
  resetProviderCooldowns,
} from '../src/server/providers/retry.js';
import type { AgentRequest, AgentResult, LlmProvider } from '../src/server/providers/types.js';
import { sanitizeToolSchema, TOOL_SPECS } from '../src/server/tools.js';

const generateContent = vi.hoisted(() => vi.fn());

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent };
  },
}));

class StubProvider implements LlmProvider {
  calls = 0;
  constructor(
    readonly name: string,
    readonly model: string,
    private readonly fn: () => Promise<AgentResult>,
  ) {}

  run(): Promise<AgentResult> {
    this.calls += 1;
    return this.fn();
  }
}

const ok: AgentResult = { answer: 'ok', toolCalls: [], truncated: false };
const req: AgentRequest = {
  system: 's',
  messages: [{ role: 'user', text: 'q' }],
  tools: [],
  execute: async () => ({ pong: true }),
  maxSteps: 3,
};

function statusError(status: number, message: string): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

function jsonResponse(body: string, status: number): Response {
  return new Response(body, { status, headers: { 'Content-Type': 'application/json' } });
}

afterEach(() => {
  resetProviderCooldowns();
  generateContent.mockReset();
  vi.unstubAllGlobals();
});

describe('sanitizeToolSchema', () => {
  it('strips keywords Gemini and OpenRouter reject and keeps the rest', () => {
    const clean = sanitizeToolSchema({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      additionalProperties: false,
      required: ['limit'],
      properties: {
        limit: { type: 'integer', default: 20, description: 'How many', minimum: 1, maximum: 50 },
        status: { type: 'string', enum: ['COMPLETED', 'REJECTED'] },
        id: { type: 'string', format: 'uuid', pattern: '^x$' },
      },
    });
    expect(clean).toEqual({
      type: 'object',
      required: ['limit'],
      properties: {
        limit: { type: 'integer', description: 'How many', minimum: 1, maximum: 50 },
        status: { type: 'string', enum: ['COMPLETED', 'REJECTED'] },
        id: { type: 'string' },
      },
    });
    expect(JSON.stringify(clean)).not.toContain('additionalProperties');
  });

  it('publishes tool specs without additionalProperties, $schema, or default', () => {
    expect(TOOL_SPECS.length).toBeGreaterThan(0);
    for (const spec of TOOL_SPECS) {
      const encoded = JSON.stringify(spec.parameters);
      expect(spec.parameters.type).toBe('object');
      expect(encoded).not.toContain('additionalProperties');
      expect(encoded).not.toContain('$schema');
      expect(encoded).not.toContain('"default"');
    }
  });
});

describe('free OpenRouter defaults', () => {
  it('uses the free router and :free fallbacks, still honoring an explicit slug', () => {
    expect(DEFAULT_OPENROUTER_MODEL).toBe('openrouter/free');
    expect(OPENROUTER_FALLBACK_MODELS.every((slug) => slug.endsWith(':free'))).toBe(true);
    expect(OPENROUTER_FALLBACK_MODELS.join(' ')).not.toContain('gpt-4o-mini');
    const candidates = openRouterModelCandidates('openai/gpt-4o-mini', {} as NodeJS.ProcessEnv);
    expect(candidates[0]).toBe('openai/gpt-4o-mini');
    expect(candidates[1]?.endsWith(':free')).toBe(true);
  });
});

describe('isProviderUnavailable', () => {
  it.each([
    [400, 'This model does not support tool use'],
    [401, 'invalid api key'],
    [402, 'Payment Required'],
    [403, 'permission denied'],
    [404, 'model not found'],
    [429, 'quota'],
    [504, 'gateway timeout'],
  ])('treats HTTP %i as failover', (status, message) => {
    expect(isProviderUnavailable(statusError(status, message))).toBe(true);
  });

  it('leaves a plain 400 on the current provider', () => {
    expect(isProviderUnavailable(statusError(400, 'invalid request'))).toBe(false);
  });

  it('treats a dropped connection as failover', () => {
    const dropped = new TypeError('fetch failed', { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } });
    expect(isProviderUnavailable(dropped)).toBe(true);
  });
});

describe('provider cooldown', () => {
  it('skips a 429 for about two minutes and a 402 or policy block for about fifteen', () => {
    const rpm = statusError(429, 'rate limit');
    const paid = statusError(402, 'Payment Required');
    const policy = statusError(404, '0 endpoints out of 1 requested are available matching your data policy');
    noteFailure('gemini:lite', rpm, 1_000);
    noteFailure('openrouter:paid', paid, 1_000);
    noteFailure('openrouter:policy', policy, 1_000);
    expect(isCoolingDown('gemini:lite', 1_000 + COOLDOWN_RPM_MS - 1)).toBe(true);
    expect(isCoolingDown('gemini:lite', 1_000 + COOLDOWN_RPM_MS)).toBe(false);
    expect(isCoolingDown('openrouter:paid', 1_000 + COOLDOWN_QUOTA_MS - 1)).toBe(true);
    expect(isCoolingDown('openrouter:paid', 1_000 + COOLDOWN_QUOTA_MS)).toBe(false);
    expect(isCoolingDown('openrouter:policy', 1_000 + COOLDOWN_QUOTA_MS - 1)).toBe(true);
  });

  it('does not call a cooled primary again', async () => {
    const primary = new StubProvider('gemini', 'flash', async () => {
      throw statusError(429, 'quota');
    });
    const secondary = new StubProvider('openrouter', 'free', async () => ({ ...ok, answer: 'backup' }));
    const chain = new FallbackChainProvider(primary, secondary);
    expect((await chain.run(req)).answer).toBe('backup');
    expect((await chain.run(req)).answer).toBe('backup');
    expect(primary.calls).toBe(1);
    expect(secondary.calls).toBe(2);
  });

  it('skips both sides when each is cooling down', async () => {
    noteFailure(modelScope('gemini', 'flash'), statusError(402, 'Payment Required'), Date.now());
    noteFailure(modelScope('openrouter', 'free'), statusError(402, 'Payment Required'), Date.now());
    const primary = new StubProvider('gemini', 'flash', async () => ok);
    const secondary = new StubProvider('openrouter', 'free', async () => ok);
    const chain = new FallbackChainProvider(primary, secondary);
    await expect(chain.run(req)).rejects.toMatchObject({ status: 503 });
    expect(primary.calls).toBe(0);
    expect(secondary.calls).toBe(0);
  });
});

describe('FallbackChainProvider status matrix', () => {
  it.each([401, 402, 403, 504])('falls over on HTTP %i', async (status) => {
    const primary = new StubProvider('gemini', 'flash', async () => {
      throw statusError(status, `upstream ${status}`);
    });
    const secondary = new StubProvider('openrouter', 'free', async () => ({ ...ok, answer: 'backup' }));
    const chain = new FallbackChainProvider(primary, secondary);
    expect((await chain.run(req)).answer).toBe('backup');
    expect(chain.lastUsed).toBe('secondary');
  });

  it('falls over on a tool-schema 400 and not on a plain 400', async () => {
    const toolPrimary = new StubProvider('openrouter', 'free', async () => {
      throw statusError(400, 'This model does not support tool use');
    });
    const secondary = new StubProvider('gemini', 'flash', async () => ({ ...ok, answer: 'backup' }));
    const toolChain = new FallbackChainProvider(toolPrimary, secondary);
    expect((await toolChain.run(req)).answer).toBe('backup');

    resetProviderCooldowns();
    const plainPrimary = new StubProvider('openrouter', 'free', async () => {
      throw statusError(400, 'invalid request');
    });
    const plainChain = new FallbackChainProvider(plainPrimary, secondary);
    await expect(plainChain.run(req)).rejects.toThrow('invalid request');
    expect(secondary.calls).toBe(1);
  });

  it('falls over on a network error', async () => {
    const primary = new StubProvider('gemini', 'flash', async () => {
      throw new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } });
    });
    const secondary = new StubProvider('openrouter', 'free', async () => ({ ...ok, answer: 'backup' }));
    const chain = new FallbackChainProvider(primary, secondary);
    expect((await chain.run(req)).answer).toBe('backup');
  });
});

describe('GeminiProvider', () => {
  it('omits functionResponse id when the call id is missing', async () => {
    let echoed: { parts?: { functionResponse?: { id?: string; name?: string } }[] }[] = [];
    generateContent.mockImplementation(async (args: { contents: typeof echoed }) => {
      if (generateContent.mock.calls.length === 1) {
        return {
          functionCalls: [{ name: 'ping', args: {} }],
          candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'ping', args: {} } }] } }],
        };
      }
      echoed = args.contents;
      return { text: 'done', functionCalls: [] };
    });
    const result = await new GeminiProvider('key').run(req);
    const response = echoed.flatMap((turn) => turn.parts ?? []).find((part) => part.functionResponse)?.functionResponse;
    expect(result.answer).toBe('done');
    expect(response?.name).toBe('ping');
    expect(response).not.toHaveProperty('id');
  });

  it('keeps functionResponse id when the call has one', async () => {
    let echoed: { parts?: { functionResponse?: { id?: string } }[] }[] = [];
    generateContent.mockImplementation(async (args: { contents: typeof echoed }) => {
      if (generateContent.mock.calls.length === 1) {
        return {
          functionCalls: [{ id: 'call-1', name: 'ping', args: {} }],
          candidates: [{ content: { role: 'model', parts: [{ functionCall: { id: 'call-1', name: 'ping', args: {} } }] } }],
        };
      }
      echoed = args.contents;
      return { text: 'done', functionCalls: [] };
    });
    await new GeminiProvider('key').run(req);
    const response = echoed.flatMap((turn) => turn.parts ?? []).find((part) => part.functionResponse)?.functionResponse;
    expect(response?.id).toBe('call-1');
  });

  it('walks free-tier buckets once each on 429 and then skips them', async () => {
    const models: string[] = [];
    generateContent.mockImplementation(async (args: { model: string }) => {
      models.push(args.model);
      throw statusError(429, 'quota');
    });
    const provider = new GeminiProvider('key');
    await expect(provider.run(req)).rejects.toMatchObject({ status: 429 });
    expect(models).toEqual(['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-flash-lite-latest']);
    await expect(provider.run(req)).rejects.toMatchObject({ status: 429 });
    expect(models).toEqual(['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-flash-lite-latest']);
  });
});

describe('OpenRouterProvider failover', () => {
  it('advances to the next free slug on a tool-support 400', async () => {
    const models: string[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as { model: string };
      models.push(body.model);
      if (models.length === 1) return jsonResponse(JSON.stringify({ error: { message: 'This model does not support tool use' } }), 400);
      return jsonResponse(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), 200);
    });
    const result = await new OpenRouterProvider('key', 'openrouter/free').run(req);
    expect(result.answer).toBe('ok');
    expect(models[0]).toBe('openrouter/free');
    expect(models[1]?.endsWith(':free')).toBe(true);
  });

  it('advances past a 402 paid slug and then cools those models', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', async () => {
      calls += 1;
      return jsonResponse(JSON.stringify({ error: { message: 'Payment Required' } }), 402);
    });
    const openrouter = new OpenRouterProvider('key', 'openai/gpt-4o-mini');
    const gemini = new StubProvider('gemini', 'flash', async () => ({ ...ok, answer: 'from gemini' }));
    const chain = new FallbackChainProvider(openrouter, gemini);
    expect((await chain.run(req)).answer).toBe('from gemini');
    const firstWave = calls;
    expect(firstWave).toBeGreaterThan(1);
    expect((await chain.run(req)).answer).toBe('from gemini');
    expect(calls).toBe(firstWave);
  });

  it('stops on a policy block after one fetch and does not call again while cooling', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', async () => {
      calls += 1;
      return jsonResponse(JSON.stringify({
        error: { message: '0 endpoints out of 1 requested are available matching your guardrail restrictions and data policy.' },
      }), 404);
    });
    const openrouter = new OpenRouterProvider('key', 'openrouter/free');
    const gemini = new StubProvider('gemini', 'flash', async () => ({ ...ok, answer: 'from gemini' }));
    const chain = new FallbackChainProvider(openrouter, gemini);
    expect((await chain.run(req)).answer).toBe('from gemini');
    expect((await chain.run(req)).answer).toBe('from gemini');
    expect(calls).toBe(1);
  });

  it('does not walk candidates on 401 or 403', async () => {
    for (const status of [401, 403]) {
      resetProviderCooldowns();
      let calls = 0;
      vi.stubGlobal('fetch', async () => {
        calls += 1;
        return jsonResponse(JSON.stringify({ error: { message: 'nope' } }), status);
      });
      const openrouter = new OpenRouterProvider('key', 'openrouter/free');
      const gemini = new StubProvider('gemini', 'flash', async () => ({ ...ok, answer: 'backup' }));
      const chain = new FallbackChainProvider(openrouter, gemini);
      expect((await chain.run(req)).answer).toBe('backup');
      expect(calls).toBe(1);
    }
  });
});

/** Milliseconds to wait so calls stay under a requests-per-minute cap. */
export function paceDelayMs(lastCallAt: number, now: number, minIntervalMs: number): number {
  if (minIntervalMs <= 0 || lastCallAt <= 0) return 0;
  return Math.max(0, lastCallAt + minIntervalMs - now);
}

export function geminiMinIntervalMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(env.GEMINI_MIN_INTERVAL_MS ?? 0);
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
}

/** How long Gemini asked us to wait, including "21h57m43s" and retryDelay seconds. */
export function suggestedRetryMs(error: unknown): number | undefined {
  const message = error instanceof Error ? error.message : String(error);
  const human = /retry in (?:(\d+)h)?(?:(\d+)m)?([\d.]+)s/.exec(message);
  if (human) {
    const hours = Number(human[1] ?? 0);
    const minutes = Number(human[2] ?? 0);
    const seconds = Number(human[3] ?? 0);
    return ((hours * 60 + minutes) * 60 + seconds) * 1000;
  }
  const json = /retryDelay"\s*:\s*"([\d.]+)s/.exec(message);
  return json ? Number(json[1]) * 1000 : undefined;
}

/**
 * The free daily cap tells us to wait for hours. Sleeping 60s and calling again
 * cannot succeed, and doing it for every question keeps CI busy for most of an hour.
 */
export function isLongQuotaWait(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  if (/GenerateRequestsPerDay|per day/i.test(message)) return true;
  const wait = suggestedRetryMs(error);
  return wait !== undefined && wait > 120_000;
}

/** How long to wait before retrying a rate-limited or unavailable model call. */
export function retryDelayMs(error: unknown, attempt: number, capMs = 60_000): number {
  const suggestedMs = suggestedRetryMs(error) ?? 0;
  const backoffMs = 2 ** attempt * 1000;
  return Math.min(capMs, Math.max(suggestedMs + 1_500, backoffMs));
}

/** Dropped connections and header timeouts have no HTTP status, but they are transient. */
export function isNetworkError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { cause?: { code?: string } }).cause?.code ?? '';
  if (code.startsWith('UND_ERR') || code === 'ECONNRESET' || code === 'ETIMEDOUT' || code === 'EAI_AGAIN' || code === 'ENOTFOUND') {
    return true;
  }
  return error.message === 'fetch failed';
}

function statusFromMessage(message: string): number | undefined {
  const match = /"code"\s*:\s*(429|5\d\d)/.exec(message);
  return match ? Number(match[1]) : undefined;
}

/** 429, 5xx, and transport failures are worth retrying. Anything else is a real request error. */
export function retryableStatus(error: unknown): number | undefined {
  const message = error instanceof Error ? error.message : '';
  const status = (error as { status?: number }).status ?? statusFromMessage(message);
  if (status === 429 || (status ?? 0) >= 500) return status;
  if (isNetworkError(error)) return 503;
  return undefined;
}

/** Gemini was overloaded or missed its deadline. That is not a wrong answer. */
export function isModelOutage(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const status = retryableStatus(error);
  if (status === 429 || (status !== undefined && status >= 500) || isNetworkError(error)) return true;
  return /RESOURCE_EXHAUSTED|UNAVAILABLE|DEADLINE_EXCEEDED|high demand|Deadline expired/i.test(message);
}

/**
 * OpenRouter returns 404 when no endpoint matches the guardrail / data policy, and Google returns
 * NOT_FOUND for a retired model id. Neither is transient: another model is the only way forward.
 */
const MODEL_MISSING_PATTERN =
  /no endpoints|endpoints out of|guardrail|data policy|model not found|is not found|not supported for generateContent|NOT_FOUND/i;

export function isModelMissing(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  if ((error as { status?: number }).status === 404) return true;
  return MODEL_MISSING_PATTERN.test(message);
}

/**
 * A guardrail / data-policy rejection applies to the whole OpenRouter account,
 * not to one slug, so walking candidates cannot help: every model has the same
 * block. Distinct from a plain 404 (retired slug), which does move on.
 */
const POLICY_BLOCKED_PATTERN = /guardrail|data policy|endpoints out of|no endpoints/i;

export function isPolicyBlocked(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return POLICY_BLOCKED_PATTERN.test(message);
}

const STATUS_IN_MESSAGE = /"code"\s*:\s*(400|401|402|403|404|429|5\d\d)/;
const STATUS_PREFIX = /^(?:OpenRouter|Gemini) (400|401|402|403|404|429|5\d\d)\b/;

/** HTTP status from a thrown provider error, including OpenRouter's `OpenRouter 402:` prefix. */
export function errorStatus(error: unknown): number | undefined {
  const direct = (error as { status?: number }).status;
  if (typeof direct === 'number' && direct >= 400 && direct <= 599) return direct;
  const message = error instanceof Error ? error.message : String(error ?? '');
  const prefixed = STATUS_PREFIX.exec(message);
  if (prefixed?.[1]) return Number(prefixed[1]);
  const coded = STATUS_IN_MESSAGE.exec(message);
  if (coded?.[1]) return Number(coded[1]);
  return statusFromMessage(message);
}

const TOOL_SCHEMA_PATTERN =
  /support tool use|function calling|does not support tools|tool use|additionalProperties|functionResponse|invalid schema|unsupported keyword|unknown name/i;

/** 400s that mean the model or parser rejected tools / JSON Schema, not a bad user prompt. */
export function isToolSchemaError(error: unknown): boolean {
  if (errorStatus(error) !== 400) return false;
  const message = error instanceof Error ? error.message : String(error ?? '');
  return TOOL_SCHEMA_PATTERN.test(message);
}

/**
 * Fail over to the next provider. Plain 400s (a bad prompt) stay put.
 * Tool/schema 400s, auth and payment failures, missing models, 429s, 5xx, and
 * network timeouts all move on.
 */
export function isProviderUnavailable(error: unknown): boolean {
  if (isToolSchemaError(error)) return true;
  const status = errorStatus(error);
  if (status === 401 || status === 402 || status === 403) return true;
  return isModelOutage(error) || isModelMissing(error);
}

/** Short skip after a per-minute 429. Long skip after payment, daily quota, or a policy block. */
export const COOLDOWN_RPM_MS = 2 * 60_000;
export const COOLDOWN_QUOTA_MS = 15 * 60_000;

/** Account-wide OpenRouter block. Walking slugs cannot clear it. */
export const OPENROUTER_POLICY_SCOPE = 'openrouter:policy';

const cooldowns = new Map<string, number>();

export function modelScope(provider: string, model: string): string {
  return `${provider}:${model}`;
}

export function cooldownMsFor(error: unknown): number | null {
  if (isPolicyBlocked(error) || isToolSchemaError(error)) return COOLDOWN_QUOTA_MS;
  const status = errorStatus(error);
  if (status === 402 || isLongQuotaWait(error)) return COOLDOWN_QUOTA_MS;
  if (status === 429) return COOLDOWN_RPM_MS;
  return null;
}

/** Remember a dead provider or model so the next request does not call it. */
export function noteFailure(scope: string, error: unknown, now = Date.now()): void {
  const wait = cooldownMsFor(error);
  if (wait === null) return;
  const until = now + wait;
  const previous = cooldowns.get(scope);
  if (previous === undefined || until > previous) cooldowns.set(scope, until);
}

export function isCoolingDown(scope: string, now = Date.now()): boolean {
  const until = cooldowns.get(scope);
  if (until === undefined) return false;
  if (now >= until) {
    cooldowns.delete(scope);
    return false;
  }
  return true;
}

export function resetProviderCooldowns(): void {
  cooldowns.clear();
}

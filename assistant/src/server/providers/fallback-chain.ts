import { isCoolingDown, isProviderUnavailable, modelScope, noteFailure } from './retry.js';
import { deadlineError, type AgentRequest, type AgentResult, type LlmProvider } from './types.js';

async function withinDeadline(provider: LlmProvider, request: AgentRequest): Promise<AgentResult> {
  if (request.deadlineAt === undefined) return provider.run(request);
  const remaining = request.deadlineAt - Date.now();
  if (remaining <= 0) throw deadlineError();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      provider.run(request),
      new Promise<AgentResult>((_resolve, reject) => {
        timer = setTimeout(() => reject(deadlineError()), remaining);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Tries primary, then secondary. 401/402/403, tool-schema 400s, 404s, 429s, 5xx,
 * and network timeouts fail over. A cooled provider is skipped with no call.
 */
export class FallbackChainProvider implements LlmProvider {
  readonly name;
  readonly model;
  /** Set after each run so the BFF can label which side answered in the audit line. */
  lastUsed: 'primary' | 'secondary' = 'primary';

  constructor(
    private readonly primary: LlmProvider,
    private readonly secondary: LlmProvider,
  ) {
    this.name = `${primary.name}+${secondary.name}`;
    this.model = `${primary.model} → ${secondary.model}`;
  }

  /** Name of the provider that ran last. */
  get lastProviderName(): string {
    return this.lastUsed === 'secondary' ? this.secondary.name : this.primary.name;
  }

  async run(request: AgentRequest): Promise<AgentResult> {
    const primaryScope = modelScope(this.primary.name, this.primary.model);
    const secondaryScope = modelScope(this.secondary.name, this.secondary.model);
    const primaryRequest = request.deadlineAt === undefined ? request : {
      ...request,
      deadlineAt: Date.now() + Math.floor(Math.max(0, request.deadlineAt - Date.now()) * 0.45),
    };
    if (!isCoolingDown(primaryScope)) {
      try {
        this.lastUsed = 'primary';
        return await withinDeadline(this.primary, primaryRequest);
      } catch (error) {
        noteFailure(primaryScope, error);
        if (!isProviderUnavailable(error)) throw error;
      }
    }
    if (isCoolingDown(secondaryScope)) {
      const cooling = new Error('Assistant providers are cooling down') as Error & { status?: number };
      cooling.status = 503;
      throw cooling;
    }
    this.lastUsed = 'secondary';
    try {
      return await withinDeadline(this.secondary, request);
    } catch (error) {
      noteFailure(secondaryScope, error);
      throw error;
    }
  }
}

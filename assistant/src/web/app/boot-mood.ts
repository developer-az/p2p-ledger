import type { BootState } from './boot-steps.js';
import type { InkMood } from './ink-blob-geometry.js';

/**
 * Which InkBlob mood the real boot state calls for. Pure: it only reads the
 * steps, so the mascot can never show progress the boot does not have.
 */
export function bootMood(state: BootState): InkMood {
  if (state.complete) return 'happy';
  if (state.steps.some((step) => step.status === 'failed')) return 'alert';
  if (state.stalled) return 'thinking';
  switch (state.steps.find((step) => step.status === 'running')?.id) {
    case 'ledger':
    case 'database':
      return 'scanning';
    case 'accounts':
      return 'pointing';
    case 'insights':
      return 'thinking';
    default:
      return 'idle';
  }
}

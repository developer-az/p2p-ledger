/**
 * A tiny event bus so the add sheet can ask for a celebration without knowing who draws it. The
 * CelebrationLayer subscribes once near the app root; anything else can call `celebrate`.
 */
export type CelebrationKind = 'income' | 'spend' | 'milestone';

export interface CelebrationDetail {
  /** Cents. Shown as a "+$X" ribbon on the money bird. */
  amountMinor?: number;
  /** "Paycheck", "Apple", ... for assistive text. */
  label?: string;
}

export interface CelebrationEvent extends CelebrationDetail {
  kind: CelebrationKind;
  /** Increments per event, so a repeat of the same kind still restarts the animation. */
  id: number;
}

type Listener = (event: CelebrationEvent) => void;

const listeners = new Set<Listener>();
let counter = 0;

export function subscribeCelebrations(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function celebrate(kind: CelebrationKind, detail: CelebrationDetail = {}): void {
  counter += 1;
  const event: CelebrationEvent = { kind, id: counter, ...detail };
  for (const listener of [...listeners]) listener(event);
}

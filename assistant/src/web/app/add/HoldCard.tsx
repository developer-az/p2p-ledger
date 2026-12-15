import type { ReactElement } from 'react';
import { Icon } from '../ui.js';

/** The habit check's "pause before you log it" card: the sentence the check wrote, and two choices. */
export function HoldCard({
  message,
  onCancel,
  onConfirm,
}: {
  message: string;
  onCancel: () => void;
  onConfirm: () => void;
}): ReactElement {
  return (
    <div className="as-hold" role="region" aria-labelledby="habit-confirm-title">
      <span className="as-hold-icon" aria-hidden="true"><Icon name="alert" size={18} /></span>
      <div>
        <h3 id="habit-confirm-title">Check this spend</h3>
        <p>{message}</p>
      </div>
      <div className="as-hold-actions">
        <button type="button" className="as-ghost-btn" onClick={onCancel}>Not now</button>
        <button type="button" className="as-solid-btn" onClick={onConfirm}>Log this spend</button>
      </div>
    </div>
  );
}

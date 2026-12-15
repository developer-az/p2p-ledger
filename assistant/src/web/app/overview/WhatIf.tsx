import { useId, useState, type CSSProperties } from 'react';
import type { MoneyPlan } from '../money-plan.js';
import { money } from '../format.js';
import {
  WHAT_IF_CHIPS,
  WHAT_IF_STEP,
  whatIfCashNote,
  whatIfLine,
  whatIfMaxMinor,
  whatIfSpend,
} from './overview-math.js';

/**
 * "What if I spend…" — a playful, non-mutating preview. Real weekly-plan and cash numbers
 * drive the slider and the live bar; nothing is written to the ledger.
 */
export function WhatIf({ plan, currency }: { plan: MoneyPlan; currency: string }) {
  const id = useId();
  const inputId = `${id}-range`;
  const titleId = `${id}-title`;
  const [rawExtra, setRawExtra] = useState(0);
  const maxMinor = whatIfMaxMinor(plan);
  const extraMinor = Math.min(rawExtra, maxMinor);
  const result = whatIfSpend(plan, extraMinor);
  const cashNote = whatIfCashNote(result, currency);
  const dips = result.budgetMinor !== null ? !result.covered : !result.cashCovered;
  const basePct = Math.min(100, Math.max(0, plan.weekProgress * 100));
  const afterPct = Math.min(100, Math.max(0, result.progressAfter * 100));
  const rangePct = Math.round((extraMinor / maxMinor) * 100);
  const barLabel = result.budgetMinor !== null
    ? `Weekly plan after this spend: ${Math.round(result.progressAfter * 100)} percent used`
    : result.cashAfterMinor !== null
      ? `Cash after this spend: ${money(result.cashAfterMinor, currency)}`
      : 'Nothing to preview yet';
  const style = {
    '--pct': `${rangePct}%`,
    '--base': `${basePct}%`,
    '--after': `${afterPct}%`,
  } as CSSProperties;

  return (
    <section className="ov-wi" aria-labelledby={titleId} style={style}>
      <div className="ov-wi-head">
        <div>
          <p className="ov-kicker">Play it out</p>
          <h2 id={titleId} className="ov-wi-title">What if I spend…</h2>
        </div>
        <button type="button" className="ov-wi-reset" onClick={() => setRawExtra(0)}>
          Reset
        </button>
      </div>
      <p className="ov-wi-preview">A preview only — nothing is logged or saved.</p>

      <div className="ov-wi-chips" role="group" aria-label="Quick amounts">
        {WHAT_IF_CHIPS.map((amount) => (
          <button
            key={amount}
            type="button"
            className="ov-wi-chip"
            aria-pressed={extraMinor === amount}
            onClick={() => setRawExtra(amount)}
          >
            {money(amount, currency)}
          </button>
        ))}
        <span className="ov-wi-sum">
          <span className="ov-wi-sum-label">Hypothetical spend</span>
          <span className="ov-wi-amount fig-serif num">{money(extraMinor, currency)}</span>
        </span>
      </div>

      <label htmlFor={inputId} className="sr-only">What if I spend this much?</label>
      <input
        id={inputId}
        className="ov-wi-range"
        type="range"
        min={0}
        max={maxMinor}
        step={WHAT_IF_STEP}
        value={extraMinor}
        aria-valuetext={money(extraMinor, currency)}
        onChange={(event) => setRawExtra(Number(event.target.value))}
      />

      <div className={`ov-wi-bar${dips ? ' is-over' : ''}`} role="img" aria-label={barLabel}>
        <span className="ov-wi-bar-after" aria-hidden="true" />
        <span className="ov-wi-bar-base" aria-hidden="true" />
      </div>
      <p className={`ov-wi-line${dips ? ' is-over' : ''}`} aria-live="polite">{whatIfLine(result, currency)}</p>
      {cashNote ? <p className="ov-wi-sub">{cashNote}</p> : null}
    </section>
  );
}

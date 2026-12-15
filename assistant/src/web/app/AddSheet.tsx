import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { m, useReducedMotion } from 'motion/react';
import {
  api,
  dollarsToMinor,
  SPEND_CATEGORIES,
  type AccountRef,
  type IncomeSource,
  type SpendCategory,
  type SpendEntry,
} from '../api.js';
import './styles/add-sheet.css';
import {
  addQuickAmount,
  blobMood,
  buildNote,
  ctaLabel,
  decideHabit,
  INCOME_LABELS,
  INCOME_TILES,
  type AddMode,
  type PlaceChoice,
} from './add/add-logic.js';
import { HoldCard } from './add/HoldCard.js';
import { PlaceField } from './add/PlaceField.js';
import { PlaceGrid } from './add/PlaceGrid.js';
import { categoryLabel, categoryMeta } from './categories.js';
import { celebrate } from './celebrate/bus.js';
import { money } from './format.js';
import { InkBlob } from './InkBlob.js';
import { recordIncomeMutation, recordSpendMutation } from './ledger-mutations.js';
import type { OptimisticMutation, OptimisticResult } from './ledger-store.js';
import type { Merchant } from './merchants/catalog.js';
import { GlyphMark, MerchantTile } from './merchants/MerchantTile.js';
import { frequentMerchants, popularMerchants, searchMerchants } from './merchants/search.js';
import { enter } from './motion-presets.js';
import { Icon, Sheet, useToast } from './ui.js';

type WalletRun = (mutation: OptimisticMutation) => Promise<OptimisticResult>;

export type { AddMode } from './add/add-logic.js';

const QUICK_AMOUNTS = [5, 10, 20] as const;

interface Hold {
  amountMinor: number;
  category: SpendCategory;
  note?: string;
  label: string;
  message: string;
}

/**
 * The new-transaction sheet. Type the amount, then say where: search a place (Apple, Starbucks, rent)
 * and pick its logo, tap one of the popular places, or tap a category. A tap on a place or category
 * is the save when there is an amount; the gold button at the bottom saves whatever is picked.
 * "Got paid" swaps the places for income sources. A repeat of a recent spend is one tap, with Undo
 * on the toast. Every save celebrates: a money bird for income, a coin for a spend.
 */
export function AddSheet({
  open,
  onClose,
  me,
  recent = [],
  initialMode = 'spent',
  initialCategory,
  initialAmount,
  onChanged,
  walletRun,
  onSpent,
  onIncome,
}: {
  open: boolean;
  onClose: () => void;
  me: AccountRef;
  recent?: SpendEntry[];
  initialMode?: AddMode;
  initialCategory?: SpendCategory;
  initialAmount?: number;
  onChanged: () => Promise<void>;
  walletRun?: WalletRun;
  onSpent?: () => void;
  onIncome?: () => void;
}) {
  const toast = useToast();
  const reduce = useReducedMotion();
  const [mode, setMode] = useState<AddMode>(initialMode);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hold, setHold] = useState<Hold | null>(null);
  const [query, setQuery] = useState('');
  const [typing, setTyping] = useState(false);
  const [merchant, setMerchant] = useState<Merchant | null>(null);
  const [written, setWritten] = useState<string | null>(null);
  // The spend category picked by a place, a tile, or `initialCategory`. Null until one is chosen.
  const [category, setCategory] = useState<SpendCategory | null>(null);
  const [source, setSource] = useState<IncomeSource | null>(null);
  const [shake, setShake] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const ctaRef = useRef<HTMLButtonElement>(null);
  const typingTimer = useRef<number | undefined>(undefined);
  const shakeTimer = useRef<number | undefined>(undefined);
  const saving = useRef(false);
  const pendingSpend = useRef<{ body: string; key: string } | null>(null);
  const minor = dollarsToMinor(text);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setText(initialAmount ? (initialAmount / 100).toFixed(initialAmount % 100 === 0 ? 0 : 2) : '');
    setCategory(initialCategory ?? null);
    setSource(null);
    setQuery('');
    setMerchant(null);
    setWritten(null);
    setNote('');
    setNoteOpen(false);
    setError(null);
    setBusy(null);
    setHold(null);
  }, [open, initialMode, initialCategory, initialAmount]);

  useEffect(() => () => {
    window.clearTimeout(typingTimer.current);
    window.clearTimeout(shakeTimer.current);
  }, []);

  const place: PlaceChoice | null = merchant || written ? { merchant, written } : null;
  const placeName = merchant?.name ?? written ?? null;

  const again = useMemo(() => {
    const seen = new Set<string>();
    const rows: SpendEntry[] = [];
    for (const entry of recent) {
      const key = `${entry.category}|${entry.note ?? ''}|${entry.amountMinor}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push(entry);
      if (rows.length === 3) break;
    }
    return rows;
  }, [recent]);

  const frequent = useMemo(() => frequentMerchants(recent, 4), [recent]);
  const popular = useMemo(() => {
    const mine = new Set(frequent.map((entry) => entry.id));
    return popularMerchants().filter((entry) => !mine.has(entry.id));
  }, [frequent]);
  const results = useMemo(() => searchMerchants(query, { recent, limit: 6 }), [query, recent]);

  async function saveSpend(
    amountMinor: number,
    spendCategory: SpendCategory,
    noteText: string | undefined,
    label: string,
    confirmed = false,
  ) {
    if (saving.current) return;
    saving.current = true;
    setBusy(spendCategory);
    setError(null);
    try {
      if (!confirmed) {
        const decision = await decideHabit(() => api.checkHabit(me.id, { category: spendCategory, amountMinor }));
        if (decision.kind === 'hold') {
          setHold({ amountMinor, category: spendCategory, note: noteText, label, message: decision.message });
          return;
        }
      }
      setHold(null);
      let spendId: string | undefined;
      const body = { amountMinor, category: spendCategory, note: noteText?.trim() || undefined };
      const serialized = JSON.stringify({ accountId: me.id, ...body });
      if (pendingSpend.current?.body !== serialized)
        pendingSpend.current = { body: serialized, key: crypto.randomUUID() };
      const requestKey = pendingSpend.current.key;
      if (walletRun) {
        const base = recordSpendMutation(me.id, amountMinor, spendCategory, body.note);
        const result = await walletRun({
          ...base,
          commit: async () => {
            const created = await api.recordSpend(me.id, body, requestKey);
            spendId = created.id;
          },
        });
        if (!result.ok) throw new Error(result.error ?? 'Could not log spend');
      } else {
        const result = await api.recordSpend(me.id, body, requestKey);
        spendId = result.id;
        await onChanged();
      }
      pendingSpend.current = null;
      onSpent?.();
      toast(`Spend logged · ${money(amountMinor)} · ${label}`, {
        tone: 'good',
        action: spendId
          ? {
            label: 'Undo',
            onClick: () => {
              void api.deleteSpend(me.id, spendId!)
                .then(async () => {
                  await onChanged();
                  toast('Log removed');
                })
                .catch((e: Error) => toast(e.message, { tone: 'bad' }));
            },
          }
          : undefined,
      });
      celebrate('spend', { amountMinor, label });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      saving.current = false;
      setBusy(null);
    }
  }

  async function saveIncome(amountMinor: number, incomeSource: IncomeSource) {
    if (saving.current) return;
    saving.current = true;
    setBusy(incomeSource);
    setError(null);
    try {
      const noteText = note.trim() || undefined;
      if (walletRun) {
        const result = await walletRun(recordIncomeMutation(me.id, amountMinor, incomeSource, noteText));
        if (!result.ok) throw new Error(result.error ?? 'Could not log income');
      } else {
        await api.recordIncome(me.id, { amountMinor, source: incomeSource, note: noteText });
        await onChanged();
      }
      onIncome?.();
      toast(`Income recorded · ${money(amountMinor)} · ${INCOME_LABELS[incomeSource]}`, { tone: 'good' });
      celebrate('income', { amountMinor, label: INCOME_LABELS[incomeSource] });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      saving.current = false;
      setBusy(null);
    }
  }

  /** The amount is missing: shake the field (CSS, so the input is never remounted) and focus it. */
  const nudgeAmount = () => {
    window.clearTimeout(shakeTimer.current);
    setShake(false);
    window.requestAnimationFrame(() => {
      setShake(true);
      shakeTimer.current = window.setTimeout(() => setShake(false), 480);
    });
    amountRef.current?.focus();
  };

  /** Focus moves after the key event finishes, so the Enter that picked a place never also presses Save. */
  const focusNext = (haveAmount: boolean) => {
    window.setTimeout(() => (haveAmount ? ctaRef.current : amountRef.current)?.focus(), 0);
  };

  /** A place chosen from the search list: mark it, set its category, do not save yet. */
  function choosePlace(next: Merchant) {
    setMerchant(next);
    setWritten(null);
    setCategory(next.category);
    setQuery('');
    setError(null);
    focusNext(minor !== null);
  }

  function useAsWritten(value: string) {
    setMerchant(null);
    setWritten(value);
    setCategory((current) => current ?? 'other');
    setQuery('');
    setError(null);
    focusNext(minor !== null);
  }

  function removePlace() {
    if (busy) return;
    setMerchant(null);
    setWritten(null);
    setCategory(null);
    window.setTimeout(() => searchRef.current?.focus(), 0);
  }

  /** A popular or frequent tile: the tap is the save when there is an amount. */
  function tapPlace(next: Merchant) {
    if (busy) return;
    if (minor === null) {
      choosePlace(next);
      nudgeAmount();
      return;
    }
    void saveSpend(minor, next.category, buildNote({ merchant: next, written: null }, note), next.name);
  }

  /** A category tile: with a place picked it only changes the category; otherwise the tap saves. */
  function tapCategory(next: SpendCategory) {
    if (busy) return;
    if (place) {
      setCategory(next);
      return;
    }
    if (minor === null) {
      setCategory(next);
      nudgeAmount();
      return;
    }
    void saveSpend(minor, next, buildNote(null, note), categoryLabel(next));
  }

  function tapSource(next: IncomeSource) {
    if (busy) return;
    if (minor === null) {
      setSource(next);
      nudgeAmount();
      return;
    }
    void saveIncome(minor, next);
  }

  function submit() {
    if (busy || hold) return;
    if (minor === null) {
      nudgeAmount();
      return;
    }
    if (mode === 'got') {
      void saveIncome(minor, source ?? 'salary');
      return;
    }
    if (!category) {
      setError('Pick a place or a category first.');
      searchRef.current?.focus();
      return;
    }
    void saveSpend(minor, category, buildNote(place, note), placeName ?? categoryLabel(category));
  }

  const switchMode = (next: AddMode) => {
    if (saving.current || next === mode) return;
    setMode(next);
    setCategory(null);
    setSource(null);
    setQuery('');
    setMerchant(null);
    setWritten(null);
    setError(null);
  };

  const onQuery = (next: string) => {
    setQuery(next);
    setError(null);
    setTyping(true);
    window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => setTyping(false), 520);
  };

  const mood = blobMood({
    mode,
    typing,
    query,
    resultCount: results.length,
    placed: place !== null,
    error: error !== null,
    held: hold !== null,
    busy: busy !== null,
  });

  const prompt = minor === null
    ? mode === 'spent' ? 'How much?' : 'How much came in?'
    : mode === 'spent' ? 'Where was it?' : 'Where did it come from?';
  const ready = minor !== null && (mode === 'got' || category !== null);
  const amountStyle = { width: `${Math.max(text.length, 1)}ch` } as CSSProperties;

  return (
    <Sheet
      open={open}
      title={mode === 'spent' ? 'Add a spend' : 'Add money in'}
      subtitle={mode === 'spent' ? 'Amount, place, done.' : 'Amount, source, done.'}
      size="wide"
      className="as-panel"
      onClose={() => { if (!saving.current) onClose(); }}
    >
      <form
        className={`as-form is-${mode}`}
        noValidate
        onSubmit={(e) => { e.preventDefault(); submit(); }}
      >
        <div className="as-top">
          <div className="as-seg" role="radiogroup" aria-label="What happened" data-mode={mode}>
            <span className="as-seg-thumb" aria-hidden="true" />
            <button type="button" role="radio" disabled={busy !== null} aria-checked={mode === 'spent'} onClick={() => switchMode('spent')}>Spent</button>
            <button type="button" role="radio" disabled={busy !== null} aria-checked={mode === 'got'} onClick={() => switchMode('got')}>Got paid</button>
          </div>
          <div className="as-blob" aria-hidden="true">
            <InkBlob size={78} mood={mood} gaze />
          </div>
        </div>

        <div className={`as-amount${minor !== null ? ' has-value' : ''}${shake ? ' is-shaking' : ''}`}>
          <span key={text} className="as-amount-glint" aria-hidden="true" />
          <span className="as-amount-sign" aria-hidden="true">{mode === 'got' ? '+$' : '$'}</span>
          <input
            ref={amountRef}
            className="as-amount-input"
            style={amountStyle}
            disabled={busy !== null}
            data-autofocus
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={text}
            onChange={(e) => { setText(e.target.value); setError(null); setHold(null); }}
            aria-label="Amount"
            aria-describedby="as-prompt"
          />
          <span className="as-amount-line" aria-hidden="true" />
        </div>

        <div className="as-quick" role="group" aria-label="Add to the amount">
          <p className="as-prompt" id="as-prompt" aria-live="polite">{prompt}</p>
          <div className="as-quick-chips">
            {QUICK_AMOUNTS.map((n) => (
              <button
                key={n}
                type="button"
                className="as-quick-chip"
                disabled={busy !== null}
                aria-label={`Add $${n}`}
                onClick={() => { setText(addQuickAmount(minor, n)); setError(null); setHold(null); }}
              >
                +${n}
              </button>
            ))}
          </div>
        </div>

        {hold && mode === 'spent' ? (
          <m.div {...enter(reduce)}>
            <HoldCard
              message={hold.message}
              onCancel={() => setHold(null)}
              onConfirm={() => void saveSpend(hold.amountMinor, hold.category, hold.note, hold.label, true)}
            />
          </m.div>
        ) : null}

        {hold && mode === 'spent' ? null : mode === 'spent' ? (
          <>
            {again.length > 0 ? (
              <div className="as-again" role="group" aria-label="Log a recent spend again">
                <span className="as-kicker">Again</span>
                {again.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    className="as-again-chip"
                    disabled={busy !== null}
                    onClick={() => void saveSpend(entry.amountMinor, entry.category, entry.note ?? undefined, entry.note || categoryLabel(entry.category))}
                  >
                    {entry.note || categoryLabel(entry.category)}
                    <b>{entry.amount}</b>
                  </button>
                ))}
              </div>
            ) : null}

            {place ? (
              <div className="as-chip" role="group" aria-label="Selected place">
                {merchant ? (
                  <MerchantTile merchant={merchant} size={42} />
                ) : (
                  <span className="mt mt-cat" style={{ '--mt-size': '42px' } as CSSProperties} aria-hidden="true"><GlyphMark name="tag" size={22} /></span>
                )}
                <span className="as-chip-main">
                  <b>{placeName}</b>
                  <span>{categoryLabel(category ?? 'other')}</span>
                </span>
                <button type="button" className="as-chip-x" aria-label={`Remove ${placeName ?? 'place'}`} disabled={busy !== null} onClick={removePlace}>
                  <Icon name="x" size={14} />
                </button>
              </div>
            ) : (
              <>
                <PlaceField
                  query={query}
                  onQuery={onQuery}
                  results={results}
                  disabled={busy !== null}
                  inputRef={searchRef}
                  onSelect={choosePlace}
                  onWritten={useAsWritten}
                />
                {query.trim() ? null : (
                  <PlaceGrid frequent={frequent} popular={popular} onPick={tapPlace} disabled={busy !== null} />
                )}
              </>
            )}

            <div className="as-section">
              <h3 className="as-kicker" id="as-cat-title">{place ? 'Category' : 'Or pick a category'}</h3>
              <div className="as-cats" role="group" aria-labelledby="as-cat-title">
                {SPEND_CATEGORIES.map((choice) => {
                  const meta = categoryMeta(choice);
                  const picked = category === choice;
                  return (
                    <button
                      key={choice}
                      type="button"
                      className={`as-cat${picked ? ' is-picked' : ''}`}
                      style={{ '--cat': meta.color } as CSSProperties}
                      disabled={busy !== null}
                      aria-pressed={picked}
                      aria-busy={busy === choice}
                      onClick={() => tapCategory(choice)}
                    >
                      <span className="as-cat-icon" aria-hidden="true"><Icon name={meta.icon} size={18} /></span>
                      <span>{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        ) : (
          <div className="as-section">
            <h3 className="as-kicker" id="as-src-title">Where it came from</h3>
            <div className="as-sources" role="group" aria-labelledby="as-src-title">
              {INCOME_TILES.map((tile) => {
                const picked = source === tile.source;
                const fallback = source === null && tile.source === 'salary';
                return (
                  <button
                    key={tile.source}
                    type="button"
                    className={`as-source${picked ? ' is-picked' : ''}${fallback ? ' is-default' : ''}`}
                    disabled={busy !== null}
                    aria-pressed={picked}
                    aria-busy={busy === tile.source}
                    onClick={() => tapSource(tile.source)}
                  >
                    <span className="as-source-icon" aria-hidden="true"><GlyphMark name={tile.glyph} size={22} /></span>
                    <span className="as-source-label">{tile.label}</span>
                    <span className="as-source-hint">{tile.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {hold && mode === 'spent' ? null : noteOpen ? (
          <input
            className="as-note"
            disabled={busy !== null}
            maxLength={120}
            autoFocus
            placeholder={mode === 'spent' ? 'Coffee with Sam' : 'From who? October paycheck'}
            aria-label="Note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        ) : (
          <button type="button" className="as-note-toggle" disabled={busy !== null} onClick={() => setNoteOpen(true)}>+ Add a note</button>
        )}

        {error ? (
          <p className="as-error" role="alert">
            <Icon name="alert" size={16} />
            <span>{error}</span>
          </p>
        ) : null}

        {hold && mode === 'spent' ? null : (
          <div className="as-foot">
            <button
              ref={ctaRef}
              type="submit"
              className="as-cta"
              data-ready={ready ? 'true' : 'false'}
              disabled={busy !== null}
              aria-busy={busy !== null}
            >
              <span className="as-cta-label">{ctaLabel(mode, minor)}</span>
              <Icon name="send" size={18} />
            </button>
            <p className="as-privacy">Only you see this. It never moves money.</p>
          </div>
        )}
      </form>
    </Sheet>
  );
}

import { useId, useMemo, useState, type CSSProperties, type KeyboardEvent, type ReactElement, type Ref } from 'react';
import { categoryLabel } from '../categories.js';
import type { Merchant } from '../merchants/catalog.js';
import { GlyphMark, MerchantTile } from '../merchants/MerchantTile.js';
import { highlightParts } from '../merchants/search.js';
import { Icon } from '../ui.js';

/** One row of the suggestion list: a catalogue place, or the person's own words. */
type Option =
  | { kind: 'merchant'; merchant: Merchant }
  | { kind: 'written'; text: string };

const WRITTEN_SIZE = 36;

function Highlighted({ text, query }: { text: string; query: string }): ReactElement {
  return (
    <>
      {highlightParts(text, query).map((part, i) => (part.hit ? <mark key={i}>{part.text}</mark> : <span key={i}>{part.text}</span>))}
    </>
  );
}

/**
 * The "Where?" field: a combobox. Type and a logo list appears (ArrowUp/Down move, Enter picks,
 * Escape closes the list before it closes the sheet). The last row is always "use what I typed", so a
 * place the catalogue does not know is one keypress away.
 */
export function PlaceField({
  query,
  onQuery,
  results,
  disabled,
  inputRef,
  onSelect,
  onWritten,
}: {
  query: string;
  onQuery: (next: string) => void;
  results: Merchant[];
  disabled?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  onSelect: (merchant: Merchant) => void;
  onWritten: (text: string) => void;
}): ReactElement {
  const listId = useId();
  const [active, setActive] = useState(0);
  const [closed, setClosed] = useState(false);
  const trimmed = query.trim();

  const options = useMemo<Option[]>(() => {
    if (!trimmed) return [];
    const rows: Option[] = results.map((merchant) => ({ kind: 'merchant', merchant }));
    rows.push({ kind: 'written', text: trimmed });
    return rows;
  }, [results, trimmed]);

  const open = options.length > 0 && !closed;
  const safeActive = Math.min(active, Math.max(options.length - 1, 0));
  const optionId = (i: number) => `${listId}-opt-${i}`;

  const choose = (option: Option | undefined) => {
    if (!option) return;
    if (option.kind === 'merchant') onSelect(option.merchant);
    else onWritten(option.text);
    setActive(0);
    setClosed(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!options.length) return;
      event.preventDefault();
      setClosed(false);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((safeActive + step + options.length) % options.length);
    } else if (event.key === 'Enter' && trimmed) {
      event.preventDefault();
      choose(options[safeActive]);
    } else if (event.key === 'Escape' && open) {
      // The list closes first; a second Escape reaches the dialog and closes the sheet.
      event.preventDefault();
      event.stopPropagation();
      setClosed(true);
    }
  };

  return (
    <div className="as-place" data-open={open ? 'true' : 'false'}>
      <div className="as-search">
        <Icon name="search" size={18} />
        <input
          ref={inputRef}
          className="as-search-input"
          type="text"
          role="combobox"
          aria-label="Where was it?"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open ? optionId(safeActive) : undefined}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="done"
          placeholder="Search a place — Apple, Starbucks, rent…"
          maxLength={60}
          disabled={disabled}
          value={query}
          onChange={(event) => {
            onQuery(event.target.value);
            setActive(0);
            setClosed(false);
          }}
          onFocus={() => setClosed(false)}
          onBlur={() => setClosed(true)}
          onKeyDown={onKeyDown}
        />
        {query ? (
          <button
            type="button"
            className="as-search-clear"
            aria-label="Clear search"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onQuery('')}
          >
            <Icon name="x" size={14} />
          </button>
        ) : null}
      </div>

      <ul id={listId} className="as-options" role="listbox" aria-label="Matching places" hidden={!open}>
        {options.map((option, i) => {
          const selected = i === safeActive;
          return (
            <li
              key={option.kind === 'merchant' ? option.merchant.id : 'written'}
              id={optionId(i)}
              role="option"
              aria-selected={selected}
              className={`as-option${selected ? ' is-active' : ''}${option.kind === 'written' ? ' is-written' : ''}`}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(option)}
            >
              {option.kind === 'merchant' ? (
                <>
                  <MerchantTile merchant={option.merchant} size={38} />
                  <span className="as-option-main">
                    <span className="as-option-name"><Highlighted text={option.merchant.name} query={trimmed} /></span>
                    <span className="as-option-sub">{categoryLabel(option.merchant.category)}</span>
                  </span>
                </>
              ) : (
                <>
                  <span className="mt mt-cat as-written-tile" style={{ '--mt-size': `${WRITTEN_SIZE}px` } as CSSProperties} aria-hidden="true">
                    <GlyphMark name="tag" size={18} />
                  </span>
                  <span className="as-option-main">
                    <span className="as-option-name">Use “{option.text}” as written</span>
                    <span className="as-option-sub">Keep your own words</span>
                  </span>
                </>
              )}
              <kbd className="as-option-key" aria-hidden="true">↵</kbd>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

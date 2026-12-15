import { useState, type ReactElement } from 'react';
import { categoryLabel } from '../categories.js';
import { merchantLabel, type Merchant } from '../merchants/catalog.js';
import { MerchantTile } from '../merchants/MerchantTile.js';

const VISIBLE = 12;

function Place({ merchant, onPick, disabled }: { merchant: Merchant; onPick: (merchant: Merchant) => void; disabled?: boolean }): ReactElement {
  return (
    <li>
      <button
        type="button"
        className="as-place-tile"
        disabled={disabled}
        aria-label={`${merchant.name}, ${categoryLabel(merchant.category)}`}
        onClick={() => onPick(merchant)}
      >
        <MerchantTile merchant={merchant} size={44} />
        <span className="as-place-label">{merchantLabel(merchant)}</span>
      </button>
    </li>
  );
}

/**
 * "Frequent for you" (places found in the person's own recent spends) over "Popular places". A tap
 * is the save when there is an amount, so these are the fast path; the rest of the catalogue opens
 * behind "More places" in a scrollable panel.
 */
export function PlaceGrid({
  frequent,
  popular,
  onPick,
  disabled,
}: {
  frequent: Merchant[];
  popular: Merchant[];
  onPick: (merchant: Merchant) => void;
  disabled?: boolean;
}): ReactElement {
  const [more, setMore] = useState(false);
  const shown = more ? popular : popular.slice(0, VISIBLE);
  const hidden = popular.length - VISIBLE;
  return (
    <div className="as-places">
      {frequent.length > 0 ? (
        <section className="as-section" aria-labelledby="as-freq-title">
          <h3 id="as-freq-title" className="as-kicker">Frequent for you</h3>
          <ul className="as-grid" role="list">
            {frequent.map((merchant) => <Place key={merchant.id} merchant={merchant} onPick={onPick} disabled={disabled} />)}
          </ul>
        </section>
      ) : null}
      <section className="as-section" aria-labelledby="as-pop-title">
        <h3 id="as-pop-title" className="as-kicker">Popular places</h3>
        <ul className={`as-grid${more ? ' is-scroll' : ''}`} role="list">
          {shown.map((merchant) => <Place key={merchant.id} merchant={merchant} onPick={onPick} disabled={disabled} />)}
        </ul>
        {hidden > 0 ? (
          <button type="button" className="as-more" aria-expanded={more} onClick={() => setMore((value) => !value)}>
            {more ? 'Fewer places' : `More places · ${hidden}`}
          </button>
        ) : null}
      </section>
    </div>
  );
}

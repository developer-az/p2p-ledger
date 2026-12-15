import type { CSSProperties, ReactElement } from 'react';
import { categoryMeta } from '../categories.js';
import type { Merchant } from './catalog.js';
import { GLYPHS } from './glyphs.js';
import { MERCHANT_ICONS } from './merchant-icons.js';
import '../styles/merchants.css';

export type TileMark = 'brand' | 'glyph' | 'mono';

/** Which of the three sources draws this merchant. Every catalogue entry resolves to one. */
export function tileMark(merchant: Pick<Merchant, 'icon' | 'mono' | 'name'>): TileMark {
  if (MERCHANT_ICONS[merchant.icon]) return 'brand';
  if (GLYPHS[merchant.icon]) return 'glyph';
  return 'mono';
}

function monogram(merchant: Pick<Merchant, 'mono' | 'name'>): string {
  return merchant.mono ?? merchant.name.trim().charAt(0).toUpperCase();
}

const STROKE = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** A stroke glyph from glyphs.ts on a 24px grid. Unknown keys fall back to the tag glyph. */
export function GlyphMark({ name, size = 20 }: { name: string; size?: number }): ReactElement {
  return (
    <svg className="mt-glyph" width={size} height={size} viewBox="0 0 24 24" strokeWidth={1.8} aria-hidden="true" focusable="false" {...STROKE}>
      <path d={GLYPHS[name] ?? GLYPHS.tag} />
    </svg>
  );
}

/**
 * The logo tile: a rounded square in the brand colour carrying a real mark, a crisp glyph, or a bold
 * monogram. Decorative: the name always sits beside it as text.
 */
export function MerchantTile({
  merchant,
  size = 40,
  className,
}: {
  merchant: Pick<Merchant, 'icon' | 'mono' | 'name' | 'category' | 'tint'>;
  size?: number;
  className?: string;
}): ReactElement {
  const mark = tileMark(merchant);
  const brandIcon = MERCHANT_ICONS[merchant.icon];
  const style = {
    '--mt-size': `${size}px`,
    '--cat': categoryMeta(merchant.category).color,
    ...(merchant.tint ? { '--mt-bg': merchant.tint.bg, '--mt-fg': merchant.tint.fg } : {}),
  } as CSSProperties;
  const text = monogram(merchant);
  return (
    <span
      className={['mt', merchant.tint ? 'mt-brand' : 'mt-cat', className].filter(Boolean).join(' ')}
      data-mark={mark}
      style={style}
      aria-hidden="true"
    >
      {mark === 'brand' && brandIcon ? (
        <svg viewBox="0 0 24 24" width="62%" height="62%" fill="currentColor" focusable="false">
          <path d={brandIcon.path} />
        </svg>
      ) : mark === 'glyph' ? (
        <GlyphMark name={merchant.icon} size={Math.round(size * 0.52)} />
      ) : (
        <span className="mt-mono" data-len={Math.min(text.length, 4)}>{text}</span>
      )}
    </span>
  );
}

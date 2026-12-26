/**
 * P2P Ledger emblem: a coin rim around a blackletter L (Pirata One glyph outline,
 * baked to a path in brand-dial units). Bold enough to read at 16px and clean at
 * 150px, drawn in currentColor so every theme and palette inherits its metal.
 *
 * The L path is transformed into the 64-unit coin: 34 units tall, centred.
 */
const GOTH_L_PATH =
  'M50 151V585Q50 622 42.0 638.0Q34 654 9 654V685L214 771L230 739Q208 739 188 713Q170 688 170 637V228Q170 148 184 132Q208 102 231 96Q284 84 348 84V56Q215 0 196.5 0.0Q178 0 146.0 16.5Q114 33 82.0 70.0Q50 107 50 151Z';
const GOTH_L_TRANSFORM = 'translate(24.13 49) scale(0.0441 -0.0441)';

export function BrandMark({
  size = 24,
  title,
  className,
}: {
  size?: number;
  title?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      className={['brand-mark', className].filter(Boolean).join(' ')}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <circle cx="32" cy="32" r="29.2" stroke="currentColor" strokeWidth="2.7" />
      <path d={GOTH_L_PATH} transform={GOTH_L_TRANSFORM} fill="currentColor" />
    </svg>
  );
}

/** "P2P" in Archivo Black + "Ledger" in Pirata One: the one wordmark used everywhere. */
export function BrandWordmark({ className }: { className?: string }) {
  return (
    <span className={['brand-wordmark', className].filter(Boolean).join(' ')} aria-hidden="true">
      <span className="brand-wordmark-p2p">P2P</span>
      <span className="brand-wordmark-ledger">Ledger</span>
    </span>
  );
}

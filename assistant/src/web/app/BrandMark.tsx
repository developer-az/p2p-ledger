import { useId } from 'react';

/**
 * P2P Ledger emblem: the InkBlob mascot, minted on a pearl-champagne coin.
 * Clean and friendly at 16px, with a soft metal rim, warm blush and gloss at
 * large sizes. Drawn as inline SVG so it renders in both themes and on the
 * dark bar; standalone favicon and app icons mirror the same design.
 */
export function BrandMark({
  size = 24,
  title,
  className,
}: {
  size?: number;
  title?: string;
  className?: string;
}) {
  const raw = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const coin = `bm-coin-${raw}`;
  const rim = `bm-rim-${raw}`;
  const blob = `bm-blob-${raw}`;
  const gloss = `bm-gloss-${raw}`;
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
      <defs>
        <radialGradient id={coin} cx="36%" cy="28%" r="78%">
          <stop offset="0" stopColor="#fffdf8" />
          <stop offset="0.58" stopColor="#f5eedf" />
          <stop offset="1" stopColor="#e2d5bc" />
        </radialGradient>
        <linearGradient id={rim} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff9e9" />
          <stop offset="0.35" stopColor="#e6cd98" />
          <stop offset="0.7" stopColor="#b69458" />
          <stop offset="1" stopColor="#8d6d3a" />
        </linearGradient>
        <radialGradient id={blob} gradientUnits="userSpaceOnUse" cx="25" cy="23" r="38">
          <stop offset="0" stopColor="#3d404b" />
          <stop offset="0.55" stopColor="#191b21" />
          <stop offset="1" stopColor="#0b0c10" />
        </radialGradient>
        <linearGradient id={gloss} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff5de" stopOpacity="0.9" />
          <stop offset="1" stopColor="#d8be8c" stopOpacity="0.35" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="29.4" fill={`url(#${coin})`} stroke={`url(#${rim})`} strokeWidth="2.6" />
      <circle cx="32" cy="32" r="25.4" stroke="#c4ab7c" strokeOpacity="0.34" strokeWidth="0.8" />
      <ellipse cx="32" cy="48.2" rx="10.5" ry="1.9" fill="#7a6238" opacity="0.26" />
      <circle cx="17.8" cy="31.4" r="3.3" fill={`url(#${blob})`} stroke={`url(#${gloss})`} strokeWidth="1" />
      <circle cx="46.2" cy="31.4" r="3.3" fill={`url(#${blob})`} stroke={`url(#${gloss})`} strokeWidth="1" />
      <ellipse cx="32" cy="32.8" rx="15.1" ry="14.6" fill={`url(#${blob})`} stroke={`url(#${gloss})`} strokeWidth="1.15" />
      <ellipse cx="26.4" cy="24.5" rx="7.4" ry="3.6" transform="rotate(-24 26.4 24.5)" fill="#fff" opacity="0.17" />
      <ellipse cx="26.2" cy="32.4" rx="4.55" ry="5.6" fill="#fbf8f0" />
      <ellipse cx="37.8" cy="32.4" rx="4.55" ry="5.6" fill="#fbf8f0" />
      <circle cx="27" cy="33" r="2.35" fill="#0b0c10" />
      <circle cx="37" cy="33" r="2.35" fill="#0b0c10" />
      <circle cx="26.15" cy="31.9" r="0.85" fill="#fff" />
      <circle cx="36.15" cy="31.9" r="0.85" fill="#fff" />
      <path d="M45.9 11.8l0.9 2.1 2.1 0.9-2.1 0.9-0.9 2.1-0.9-2.1-2.1-0.9 2.1-0.9z" fill="#fffaf0" opacity="0.9" />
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

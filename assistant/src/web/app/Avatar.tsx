import { avatarFor, monogramFromName, type AvatarConfig } from './avatar-config.js';

function Face({ presetId }: { presetId: string }) {
  if (presetId === 'arc') {
    return (
      <>
        <circle cx="24" cy="28" r="3" fill="var(--portrait-mark)" stroke="none" />
        <circle cx="40" cy="28" r="3" fill="var(--portrait-mark)" stroke="none" />
        <path d="M22 40c2.5 6 17.5 6 20 0" fill="none" stroke="var(--portrait-mark)" strokeWidth="3" strokeLinecap="round" />
      </>
    );
  }
  if (presetId === 'block') {
    return (
      <>
        <rect x="18" y="24" width="10" height="6" rx="2" fill="var(--portrait-mark)" />
        <rect x="36" y="24" width="10" height="6" rx="2" fill="var(--portrait-mark)" />
        <rect x="22" y="40" width="20" height="4" rx="2" fill="var(--portrait-mark)" />
      </>
    );
  }
  if (presetId === 'peak') {
    return (
      <>
        <circle cx="24" cy="27" r="3" fill="var(--portrait-mark)" stroke="none" />
        <circle cx="40" cy="27" r="3" fill="var(--portrait-mark)" stroke="none" />
        <path d="M26 42 L32 34 L38 42" fill="none" stroke="var(--portrait-mark)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      </>
    );
  }
  return (
    <>
      <circle cx="26" cy="32" r="6" fill="none" stroke="var(--portrait-mark)" strokeWidth="3" />
      <circle cx="38" cy="32" r="6" fill="none" stroke="var(--portrait-mark)" strokeWidth="3" />
      <path d="M24 44h16" stroke="var(--portrait-mark)" strokeWidth="3" strokeLinecap="round" />
    </>
  );
}

/**
 * Geometric portrait or initials. Decorative when a name is already announced;
 * otherwise the accessible name is the person's name plus any badge.
 */
export function Avatar({
  name,
  config,
  size = 32,
  decorative = false,
  className,
}: {
  name: string;
  config?: AvatarConfig | null;
  size?: number;
  decorative?: boolean;
  className?: string;
}) {
  const face = avatarFor(config);
  const badge = face.statusBadge;
  const showBadge = Boolean(badge) && size >= 48;
  const label = showBadge && badge ? `${name}, ${badge}` : name;
  const monogram = monogramFromName(name);

  return (
    <span
      className={['portrait', `portrait-palette-${face.paletteId}`, `portrait-frame-${face.frameStyle}`, className].filter(Boolean).join(' ')}
      style={{ width: size, height: showBadge ? size + 16 : size }}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? true : undefined}
    >
      <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
        <circle
          cx="32"
          cy="32"
          r="30"
          fill="var(--portrait-fill)"
          stroke={face.frameStyle === 'plain' ? 'var(--line-strong)' : 'var(--portrait-ring)'}
          strokeWidth={face.frameStyle === 'plain' ? 1.5 : 2.5}
        />
        {face.frameStyle === 'double' ? (
          <circle cx="32" cy="32" r="26" fill="none" stroke="var(--portrait-ring)" strokeWidth="1.5" />
        ) : null}
        {face.mode === 'monogram' ? (
          <text
            x="32"
            y="33"
            textAnchor="middle"
            dominantBaseline="central"
            fill="var(--portrait-mark)"
            fontSize="22"
            fontFamily="var(--font-display), Georgia, serif"
          >
            {monogram}
          </text>
        ) : (
          <Face presetId={face.presetId} />
        )}
      </svg>
      {showBadge ? <span className="portrait-badge" aria-hidden="true">{badge}</span> : null}
    </span>
  );
}

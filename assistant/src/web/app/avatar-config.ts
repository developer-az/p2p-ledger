/** A portrait is drawn in the app. It never points at an image URL. */
export interface AvatarConfig {
  mode: 'preset' | 'monogram';
  presetId: string;
  paletteId: string;
  frameStyle: string;
  statusBadge: string | null;
}

export const AVATAR_PRESETS = [
  { id: 'twin', label: 'Twin nodes' },
  { id: 'arc', label: 'Arc' },
  { id: 'block', label: 'Blocks' },
  { id: 'peak', label: 'Peak' },
] as const;

export const AVATAR_PALETTES = [
  { id: 'ink', label: 'Ink' },
  { id: 'gold', label: 'Gold' },
  { id: 'cobalt', label: 'Cobalt' },
  { id: 'emerald', label: 'Emerald' },
  { id: 'clay', label: 'Clay' },
] as const;

export const AVATAR_FRAMES = [
  { id: 'plain', label: 'Plain' },
  { id: 'line', label: 'Line' },
  { id: 'double', label: 'Double ring' },
] as const;

export const AVATAR_BADGES = [
  { id: '', label: 'None' },
  { id: 'Streak', label: 'Streak' },
  { id: 'Goal', label: 'Goal' },
] as const;

const PRESET_IDS = new Set<string>(AVATAR_PRESETS.map((item) => item.id));
const PALETTE_IDS = new Set<string>(AVATAR_PALETTES.map((item) => item.id));
const FRAME_IDS = new Set<string>(AVATAR_FRAMES.map((item) => item.id));

export function defaultAvatarConfig(): AvatarConfig {
  return {
    mode: 'preset',
    presetId: 'twin',
    paletteId: 'gold',
    frameStyle: 'line',
    statusBadge: null,
  };
}

/** People who have not saved a portrait get their initials, not a shared face. */
export function avatarFor(config: AvatarConfig | null | undefined): AvatarConfig {
  if (config) return config;
  return { ...defaultAvatarConfig(), mode: 'monogram' };
}

/** Up to two initials. A single name keeps one letter. */
export function monogramFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter((part) => part.length > 0);
  const first = parts[0];
  if (!first) return '?';
  const second = parts[1];
  if (!second) return first.slice(0, 1).toUpperCase();
  return (first.slice(0, 1) + second.slice(0, 1)).toUpperCase();
}

/** A short visible label. Markup is dropped so the badge can never be HTML. */
export function cleanBadge(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/<[^>]*>/g, '').replace(/[^A-Za-z0-9 ]/g, '').trim().slice(0, 16);
  return text.length > 0 ? text : null;
}

export function parseAvatarConfig(value: unknown): AvatarConfig | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (raw.mode !== 'preset' && raw.mode !== 'monogram') return null;
  if (typeof raw.presetId !== 'string' || !PRESET_IDS.has(raw.presetId)) return null;
  if (typeof raw.paletteId !== 'string' || !PALETTE_IDS.has(raw.paletteId)) return null;
  if (typeof raw.frameStyle !== 'string' || !FRAME_IDS.has(raw.frameStyle)) return null;
  return {
    mode: raw.mode,
    presetId: raw.presetId,
    paletteId: raw.paletteId,
    frameStyle: raw.frameStyle,
    statusBadge: cleanBadge(raw.statusBadge),
  };
}

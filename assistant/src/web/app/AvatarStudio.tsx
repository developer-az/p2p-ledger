import { m, useReducedMotion } from 'motion/react';
import {
  AVATAR_BADGES,
  AVATAR_FRAMES,
  AVATAR_PALETTES,
  AVATAR_PRESETS,
  type AvatarConfig,
} from './avatar-config.js';
import { Avatar } from './Avatar.js';
import { enter } from './motion-presets.js';

function Choice({
  group,
  value,
  current,
  label,
  onPick,
  swatch,
}: {
  group: string;
  value: string;
  current: string;
  label: string;
  onPick: (value: string) => void;
  swatch?: string;
}) {
  return (
    <label className="set-choice studio-choice">
      <input
        type="radio"
        name={group}
        value={value}
        checked={current === value}
        onChange={() => onPick(value)}
      />
      {swatch ? <span className={`portrait-swatch portrait-palette-${swatch}`} aria-hidden="true" /> : null}
      {label}
    </label>
  );
}

/** Live portrait editor. The parent saves the config with the name. */
export function AvatarStudio({
  name,
  value,
  onChange,
}: {
  name: string;
  value: AvatarConfig;
  onChange: (next: AvatarConfig) => void;
}) {
  const reduce = useReducedMotion();
  const previewKey = `${value.mode}:${value.presetId}:${value.paletteId}:${value.frameStyle}:${value.statusBadge ?? ''}`;

  return (
    <div className="studio">
      <div className="studio-preview">
        <m.div key={previewKey} {...enter(reduce)}>
          <Avatar name={name.trim() || 'You'} config={value} size={96} decorative />
        </m.div>
      </div>
      <div className="studio-fields">
        <fieldset className="set-fieldset">
          <legend className="set-legend">Portrait</legend>
          <div className="set-choices">
            <Choice group="avatar-mode" value="preset" current={value.mode} label="Geometric face" onPick={() => onChange({ ...value, mode: 'preset' })} />
            <Choice group="avatar-mode" value="monogram" current={value.mode} label="Initials" onPick={() => onChange({ ...value, mode: 'monogram' })} />
          </div>
        </fieldset>

        {value.mode === 'preset' ? (
          <fieldset className="set-fieldset">
            <legend className="set-legend">Face</legend>
            <div className="set-choices studio-faces">
              {AVATAR_PRESETS.map((preset) => (
                <label key={preset.id} className="studio-face">
                  <input
                    type="radio"
                    name="avatar-face"
                    value={preset.id}
                    checked={value.presetId === preset.id}
                    onChange={() => onChange({ ...value, presetId: preset.id })}
                  />
                  <Avatar name={name} config={{ ...value, mode: 'preset', presetId: preset.id, statusBadge: null }} size={44} decorative />
                  <span>{preset.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}

        <fieldset className="set-fieldset">
          <legend className="set-legend">Palette</legend>
          <div className="set-choices">
            {AVATAR_PALETTES.map((palette) => (
              <Choice
                key={palette.id}
                group="avatar-palette"
                value={palette.id}
                current={value.paletteId}
                label={palette.label}
                swatch={palette.id}
                onPick={(paletteId) => onChange({ ...value, paletteId })}
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="set-fieldset">
          <legend className="set-legend">Frame</legend>
          <div className="set-choices">
            {AVATAR_FRAMES.map((frame) => (
              <Choice
                key={frame.id}
                group="avatar-frame"
                value={frame.id}
                current={value.frameStyle}
                label={frame.label}
                onPick={(frameStyle) => onChange({ ...value, frameStyle })}
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="set-fieldset">
          <legend className="set-legend">Badge</legend>
          <div className="set-choices">
            {AVATAR_BADGES.map((badge) => (
              <Choice
                key={badge.label}
                group="avatar-badge"
                value={badge.id}
                current={value.statusBadge ?? ''}
                label={badge.label}
                onPick={(next) => onChange({ ...value, statusBadge: next ? next : null })}
              />
            ))}
          </div>
        </fieldset>
      </div>
    </div>
  );
}

import type { ReactNode } from 'react';
import './styles/appearance.css';
import {
  PALETTES,
  PALETTE_LABELS,
  SHAPES,
  SHAPE_LABELS,
  SURFACES,
  SURFACE_LABELS,
  type PalettePref,
  type ShapePref,
  type SurfacePref,
} from './appearance.js';
import { densityLabel, type DensityPref } from './density.js';
import type { ThemePref } from './theme.js';

const THEME_OPTIONS: { value: ThemePref; label: string; note: string }[] = [
  { value: 'system', label: 'System', note: 'Follows your device' },
  { value: 'light', label: 'Light', note: 'Bone paper, black ink' },
  { value: 'dark', label: 'Dark', note: 'Black, bone type' },
];

const DENSITY_OPTIONS: { value: DensityPref; label: string; note: string }[] = [
  { value: 'comfortable', label: densityLabel('comfortable'), note: 'Roomy rows' },
  { value: 'compact', label: densityLabel('compact'), note: 'More on screen' },
];

export interface AppearancePanelProps {
  theme: ThemePref;
  density: DensityPref;
  palette: PalettePref;
  shape: ShapePref;
  surface: SurfacePref;
  onTheme: (pref: ThemePref) => void;
  onDensity: (pref: DensityPref) => void;
  onPalette: (pref: PalettePref) => void;
  onShape: (pref: ShapePref) => void;
  onSurface: (pref: SurfacePref) => void;
  onReset: () => void;
}

interface TileGroupProps<T extends string> {
  /** Radio group name; also the id prefix. */
  name: string;
  legend: string;
  hint?: string;
  value: T;
  options: { value: T; label: string; note: string }[];
  onChange: (value: T) => void;
  /** The mini illustration inside a tile. Decorative. */
  art: (value: T) => ReactNode;
  /** Extra class on the grid, for the column count. */
  cols?: string;
}

/** A fieldset of native radios drawn as tiles. Arrow keys move the choice. */
function TileGroup<T extends string>({ name, legend, hint, value, options, onChange, art, cols }: TileGroupProps<T>) {
  return (
    <fieldset className="ap-group">
      <legend className="ap-legend">{legend}</legend>
      {hint ? <p className="ap-hint">{hint}</p> : null}
      <div className={`ap-grid ${cols ?? ''}`.trim()}>
        {options.map((option) => (
          <label key={option.value} className="ap-tile" data-value={option.value}>
            <input
              className="ap-input"
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span className="ap-art" aria-hidden="true" data-art={`${name}-${option.value}`}>
              {art(option.value)}
            </span>
            <span className="ap-name">{option.label}</span>
            <span className="ap-note">{option.note}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Settings > Appearance: theme, colour scheme, shape, surface, density, live preview. */
export function AppearancePanel(props: AppearancePanelProps) {
  const { theme, density, palette, shape, surface } = props;
  return (
    <section className="v-panel set-panel glass ap-panel" aria-labelledby="set-appearance" data-tour="settings-appearance">
      <h2 id="set-appearance">Appearance</h2>
      <p className="set-copy">
        Pick a look. Each choice applies the moment you click it and stays on this device.
      </p>

      <div className="ap-layout">
        <div className="ap-controls">
          <TileGroup
            name="settle-theme"
            legend="Theme"
            value={theme}
            options={THEME_OPTIONS}
            onChange={props.onTheme}
            cols="ap-cols-3"
            art={(v) => <i className={`ap-theme ap-theme-${v}`}><b /><b /></i>}
          />

          <TileGroup
            name="settle-palette"
            legend="Colour scheme"
            value={palette}
            options={PALETTES.map((v) => ({ value: v, ...PALETTE_LABELS[v] }))}
            onChange={props.onPalette}
            cols="ap-cols-4"
            art={(v) => (
              <i className={`ap-swatch ap-swatch-${v}`}>
                <span className="ap-metal" />
                <span className="ap-aa">Aa</span>
              </i>
            )}
          />

          <TileGroup
            name="settle-shape"
            legend="Shape"
            value={shape}
            options={SHAPES.map((v) => ({ value: v, ...SHAPE_LABELS[v] }))}
            onChange={props.onShape}
            cols="ap-cols-3"
            art={(v) => (
              <i className={`ap-shape ap-shape-${v}`}>
                <b />
                <em />
              </i>
            )}
          />

          <TileGroup
            name="settle-surface"
            legend="Surface"
            value={surface}
            options={SURFACES.map((v) => ({ value: v, ...SURFACE_LABELS[v] }))}
            onChange={props.onSurface}
            cols="ap-cols-3"
            art={(v) => (
              <i className={`ap-surface ap-surface-${v}`}>
                <b />
                <b />
              </i>
            )}
          />

          <TileGroup
            name="settle-density"
            legend="Density"
            value={density}
            options={DENSITY_OPTIONS}
            onChange={props.onDensity}
            cols="ap-cols-2"
            art={(v) => (
              <i className={`ap-density ap-density-${v}`}>
                <b />
                <b />
                <b />
                <b />
              </i>
            )}
          />
        </div>

        <aside className="ap-side" aria-label="Preview of this look">
          <p className="ap-legend">Preview</p>
          <div className="ap-preview" aria-hidden="true">
            <span className="ap-pv-tag">This week</span>
            <span className="ap-pv-figure">$184.20</span>
            <span className="ap-pv-sub">left of $320 pace</span>
            <span className="ap-pv-bar"><i /></span>
            <span className="ap-pv-row">
              <span className="btn btn-primary btn-sm">Log a spend</span>
              <span className="btn btn-sm">Details</span>
              <span className="chip">Groceries</span>
            </span>
            <span className="ap-pv-input">Search spends</span>
          </div>
          <button type="button" className="btn btn-sm ap-reset" onClick={props.onReset}>
            Reset appearance
          </button>
        </aside>
      </div>
    </section>
  );
}

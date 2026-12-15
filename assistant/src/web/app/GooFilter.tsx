import type { ReactElement } from 'react';
import { gooMatrix } from './ink-blob-geometry.js';

/* Goo filter: blur, then an alpha threshold, so shapes that overlap fuse into
   one liquid body. Dependency-free and reusable: InkBlob uses it inside its own
   SVG; the liquid tour card (phase 4) can drop <GooFilter> into any <defs>, or
   render <GooFilterSvg> once and point `filter: url(#id)` at it from CSS.
   Make a unique id with `useGooId()` from ./goo-id.ts. */

export interface GooFilterProps {
  /** Unique id. */
  id: string;
  /** Blur radius in user units. Larger means a more liquid merge. */
  blur?: number;
  /** Alpha multiplier of the threshold. */
  contrast?: number;
  /** Alpha offset of the threshold; more negative shrinks the shape. */
  shift?: number;
}

/** The <filter> element. Place it inside an <svg><defs>. */
export function GooFilter({ id, blur = 3, contrast = 18, shift = -7 }: GooFilterProps): ReactElement {
  return (
    <filter id={id} x="-25%" y="-25%" width="150%" height="150%" colorInterpolationFilters="sRGB">
      <feGaussianBlur in="SourceGraphic" stdDeviation={blur} result="blur" />
      <feColorMatrix in="blur" mode="matrix" values={gooMatrix(contrast, shift)} />
    </filter>
  );
}

/** A zero-size SVG that hosts the filter, for `filter: url(#id)` on HTML. */
export function GooFilterSvg(props: GooFilterProps): ReactElement {
  return (
    <svg className="ink-goo-host" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <GooFilter {...props} />
      </defs>
    </svg>
  );
}

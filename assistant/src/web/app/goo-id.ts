import { useId } from 'react';
import { svgId } from './ink-blob-geometry.js';

/** A unique, SVG-safe id for a goo filter (React's useId has characters url(#) dislikes). */
export function useGooId(prefix = 'ink-goo'): string {
  return svgId(prefix, useId());
}

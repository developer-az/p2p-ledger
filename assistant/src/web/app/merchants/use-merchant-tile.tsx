import { useEffect, useState, type ReactElement } from 'react';

type LogoChunk = typeof import('./logo-chunk.js');

let chunk: Promise<LogoChunk> | null = null;
/** The catalogue and logos load once, on first use, so the shell never carries them. */
export function loadMerchantLogos(): Promise<LogoChunk> {
  chunk ??= import('./logo-chunk.js');
  return chunk;
}

/**
 * The logo tile for a logged note ("Apple", "Starbucks · with Sam"), or null while the catalogue loads
 * and when the note names no known place. Rows keep their category glyph until then, so nothing shifts.
 */
export function useMerchantTile(note: string | null | undefined, category?: string, size = 36): ReactElement | null {
  const [tile, setTile] = useState<ReactElement | null>(null);
  useEffect(() => {
    let live = true;
    if (!note) {
      setTile(null);
      return undefined;
    }
    void loadMerchantLogos().then((mod) => {
      if (!live) return;
      const merchant = mod.matchMerchantByNote(note, category);
      setTile(merchant ? <mod.MerchantTile merchant={merchant} size={size} /> : null);
    }).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [note, category, size]);
  return tile;
}

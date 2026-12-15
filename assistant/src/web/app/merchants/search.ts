import { MERCHANTS, type Merchant } from './catalog.js';

/** The slice of a logged spend the picker reads. `SpendEntry` satisfies it. */
export interface RecentSpend {
  category: string;
  note?: string | null;
}

export interface SearchOptions {
  /** The person's own recent spends: places they use rank higher and head the empty state. */
  recent?: readonly RecentSpend[];
  limit?: number;
}

const DEFAULT_LIMIT = 8;
const FREQUENT_SLOTS = 4;

/**
 * Lowercase, no diacritics, no punctuation, single spaces. "McDonald's", "mcdonalds" and "Mc-Donalds"
 * all become "mcdonalds"-like keys; "AT&T" becomes "at and t"; "Disney+" becomes "disney plus".
 */
export function normalize(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\+/g, ' plus ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

interface Field {
  text: string;
  words: string[];
  squeezed: string;
}

interface Entry {
  merchant: Merchant;
  name: Field;
  aliases: Field[];
}

const field = (raw: string): Field => {
  const text = normalize(raw);
  return { text, words: text.split(' ').filter(Boolean), squeezed: text.replace(/ /g, '') };
};

let index: Entry[] | null = null;
function entries(): Entry[] {
  if (!index) {
    index = MERCHANTS.map((merchant) => ({
      merchant,
      name: field(merchant.name),
      aliases: merchant.aliases.map(field),
    }));
  }
  return index;
}

/** Letters of `q` appear in `text` in order, starting with its first letter. */
function isSubsequence(q: string, text: string): boolean {
  if (q.length > text.length || q[0] !== text[0]) return false;
  let at = 0;
  for (const ch of text) {
    if (ch === q[at]) at += 1;
    if (at === q.length) return true;
  }
  return false;
}

/** True when the strings differ by at most one insert, delete, substitute or adjacent swap. */
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  if (a.length === b.length) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  return long.slice(i + 1) === short.slice(i);
}

function fuzzyWord(q: string, words: string[]): boolean {
  return words.some((word) => withinOneEdit(q, word.slice(0, q.length)) && word.length >= q.length - 1);
}

function wordStart(tokens: string[], words: string[]): boolean {
  return tokens.every((token) => words.some((word) => word.startsWith(token)));
}

/** Score one field against the query. Higher is better; 0 is no match. */
function scoreField(q: string, tokens: string[], f: Field, isName: boolean): number {
  if (!f.text) return 0;
  // Spaces are ignored only when the person typed one ("star bucks", "mc donalds"); otherwise a
  // squeezed alias such as "foodshopping" would answer "foods".
  const joined = q.includes(' ') ? q.replace(/ /g, '') : null;
  if (f.text === q || (joined !== null && f.squeezed === joined)) return isName ? 1000 : 800;
  if (f.text.startsWith(q) || (joined !== null && f.squeezed.startsWith(joined))) return isName ? 850 : 700;
  if (wordStart(tokens, f.words)) return isName ? 600 : 560;
  if (q.length >= 2 && (f.text.includes(q) || (joined !== null && f.squeezed.includes(joined)))) return isName ? 500 : 400;
  if (q.length >= 3 && !q.includes(' ') && isSubsequence(q, f.squeezed)) return isName ? 250 : 200;
  if (q.length >= 4 && !q.includes(' ') && fuzzyWord(q, f.words)) return isName ? 160 : 150;
  return 0;
}

function scoreEntry(q: string, tokens: string[], entry: Entry): number {
  let best = scoreField(q, tokens, entry.name, true);
  for (const alias of entry.aliases) {
    if (best >= 1000) break;
    best = Math.max(best, scoreField(q, tokens, alias, false));
  }
  return best;
}

/** Places this person already uses, most used first. */
export function frequentMerchants(recent: readonly RecentSpend[] = [], limit = 6): Merchant[] {
  const counts = new Map<string, { merchant: Merchant; count: number }>();
  for (const entry of recent) {
    const merchant = matchMerchantByNote(entry.note, entry.category);
    if (!merchant) continue;
    const row = counts.get(merchant.id);
    if (row) row.count += 1;
    else counts.set(merchant.id, { merchant, count: 1 });
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.merchant.rank - b.merchant.rank)
    .slice(0, limit)
    .map((row) => row.merchant);
}

/** The catalogue in popularity order. */
export function popularMerchants(limit = MERCHANTS.length): Merchant[] {
  return [...MERCHANTS].sort((a, b) => a.rank - b.rank).slice(0, limit);
}

/**
 * Type-ahead over the catalogue. Ranking, best first: exact name, name prefix, exact alias, alias
 * prefix, word start, substring (name before alias), letters in order ("sbux" style), then one typo
 * ("grob" finds Grocery run). Ties go to the places this person uses, then to the more popular one.
 * An empty query returns "frequent for you" followed by the popular places.
 */
export function searchMerchants(query: string, options: SearchOptions = {}): Merchant[] {
  const limit = options.limit ?? DEFAULT_LIMIT;
  const q = normalize(query);
  const frequent = frequentMerchants(options.recent, FREQUENT_SLOTS);
  if (!q) {
    const seen = new Set(frequent.map((merchant) => merchant.id));
    const rest = popularMerchants().filter((merchant) => !seen.has(merchant.id));
    return [...frequent, ...rest].slice(0, limit);
  }
  const tokens = q.split(' ');
  const mine = new Map(frequent.map((merchant, i) => [merchant.id, FREQUENT_SLOTS - i]));
  const scored: { merchant: Merchant; score: number }[] = [];
  for (const entry of entries()) {
    const base = scoreEntry(q, tokens, entry);
    if (base === 0) continue;
    scored.push({ merchant: entry.merchant, score: base + (mine.get(entry.merchant.id) ?? 0) * 8 });
  }
  scored.sort((a, b) => b.score - a.score || a.merchant.rank - b.merchant.rank);
  return scored.slice(0, limit).map((row) => row.merchant);
}

let uniqueAliases: Map<string, Merchant> | null = null;
function aliasLookup(): Map<string, Merchant> {
  if (uniqueAliases) return uniqueAliases;
  const seen = new Map<string, Merchant | null>();
  for (const entry of entries()) {
    for (const alias of entry.aliases) {
      if (alias.text.length < 3) continue;
      seen.set(alias.text, seen.has(alias.text) ? null : entry.merchant);
    }
  }
  uniqueAliases = new Map();
  for (const [alias, merchant] of seen) if (merchant) uniqueAliases.set(alias, merchant);
  return uniqueAliases;
}

/**
 * The place a logged note names. Accepts "Apple", "Apple · birthday" and "Apple Store pickup" (a
 * note that starts with the name as whole words). Aliases count only when they point at one place, so
 * "sbux" matches Starbucks but "coffee" matches nothing.
 */
export function matchMerchantByNote(note: string | null | undefined, category?: string): Merchant | null {
  const head = normalize((note ?? '').split(' · ')[0] ?? '');
  if (!head) return null;
  let best: Merchant | null = null;
  let bestLength = 0;
  for (const entry of entries()) {
    const name = entry.name.text;
    if (head === name) return entry.merchant;
    if (name.length >= 3 && head.startsWith(`${name} `) && name.length > bestLength) {
      best = entry.merchant;
      bestLength = name.length;
    }
  }
  if (best) return best;
  const viaAlias = aliasLookup().get(head);
  if (viaAlias && (!category || viaAlias.category === category || !viaAlias.generic)) return viaAlias;
  return null;
}

export interface HighlightPart {
  text: string;
  hit: boolean;
}

/** Splits `text` so the part the query matched can be emphasised. No match returns one plain part. */
export function highlightParts(text: string, query: string): HighlightPart[] {
  const plain = [{ text, hit: false }];
  const q = query.trim().toLowerCase();
  if (!q) return plain;
  const lower = text.toLowerCase();
  let at = lower.indexOf(q);
  let length = q.length;
  if (at < 0) {
    // "mcdonalds" should light up the "McDonald" of "McDonald's": compare without the apostrophe.
    const stripped = lower.replace(/['’]/g, '');
    const hit = stripped.indexOf(q.replace(/['’]/g, ''));
    if (hit >= 0) {
      let seen = 0;
      let start = -1;
      for (let i = 0; i < lower.length; i += 1) {
        if (lower[i] === "'" || lower[i] === '’') continue;
        if (seen === hit) start = i;
        seen += 1;
        if (start >= 0 && seen === hit + q.replace(/['’]/g, '').length) {
          at = start;
          length = i - start + 1;
          break;
        }
      }
    }
  }
  if (at < 0) return plain;
  const parts: HighlightPart[] = [];
  if (at > 0) parts.push({ text: text.slice(0, at), hit: false });
  parts.push({ text: text.slice(at, at + length), hit: true });
  if (at + length < text.length) parts.push({ text: text.slice(at + length), hit: false });
  return parts;
}

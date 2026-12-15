import { describe, expect, it } from 'vitest';
import { SPEND_CATEGORIES } from '../src/web/api.js';
import { MERCHANTS, merchantById } from '../src/web/app/merchants/catalog.js';
import { GLYPHS } from '../src/web/app/merchants/glyphs.js';
import { MERCHANT_ICONS } from '../src/web/app/merchants/merchant-icons.js';
import { tileMark } from '../src/web/app/merchants/MerchantTile.js';
import {
  frequentMerchants,
  highlightParts,
  matchMerchantByNote,
  normalize,
  popularMerchants,
  searchMerchants,
} from '../src/web/app/merchants/search.js';

const ids = (query: string, options?: Parameters<typeof searchMerchants>[1]) =>
  searchMerchants(query, options).map((merchant) => merchant.id);

describe('merchant catalogue', () => {
  it('has 45-60 places with unique ids and ranks, and every spend category covered', () => {
    expect(MERCHANTS.length).toBeGreaterThanOrEqual(45);
    expect(MERCHANTS.length).toBeLessThanOrEqual(60);
    expect(new Set(MERCHANTS.map((m) => m.id)).size).toBe(MERCHANTS.length);
    expect(new Set(MERCHANTS.map((m) => m.rank)).size).toBe(MERCHANTS.length);
    for (const category of SPEND_CATEGORIES) {
      expect(MERCHANTS.some((m) => m.category === category), category).toBe(true);
    }
    for (const merchant of MERCHANTS) {
      expect(SPEND_CATEGORIES, merchant.id).toContain(merchant.category);
      expect(merchant.aliases.length, merchant.id).toBeGreaterThan(0);
    }
  });

  it('draws every place from a real mark: brand icon, glyph, or monogram, never empty', () => {
    const marks = { brand: 0, glyph: 0, mono: 0 };
    for (const merchant of MERCHANTS) {
      const mark = tileMark(merchant);
      marks[mark] += 1;
      if (mark === 'brand') expect(MERCHANT_ICONS[merchant.icon]?.path.length, merchant.id).toBeGreaterThan(20);
      if (mark === 'glyph') expect(GLYPHS[merchant.icon]?.length, merchant.id).toBeGreaterThan(10);
      if (mark === 'mono') expect((merchant.mono ?? merchant.name).trim().length, merchant.id).toBeGreaterThan(0);
      // Generic places take the category colour; brands carry their own tile colours.
      if (merchant.generic) expect(merchant.tint, merchant.id).toBeUndefined();
      else expect(merchant.tint, merchant.id).toBeDefined();
    }
    expect(marks.brand).toBeGreaterThanOrEqual(15);
    expect(marks.glyph).toBeGreaterThanOrEqual(10);
    // Every generated brand icon is used by some place.
    for (const key of Object.keys(MERCHANT_ICONS)) {
      expect(MERCHANTS.some((m) => m.icon === key), key).toBe(true);
    }
  });
});

describe('normalize', () => {
  it('ignores case, punctuation and diacritics', () => {
    expect(normalize("McDonald's")).toBe('mcdonalds');
    expect(normalize('  Café   Déjà-vu ')).toBe('cafe deja vu');
    expect(normalize('AT&T')).toBe('at and t');
    expect(normalize('Disney+')).toBe('disney plus');
  });
});

describe('searchMerchants ranking', () => {
  it('puts the exact name first: apple finds Apple', () => {
    expect(ids('apple')[0]).toBe('apple');
    expect(ids('Apple')[0]).toBe('apple');
    expect(ids('  APPLE!  ')[0]).toBe('apple');
  });

  it('matches name prefixes: star -> Starbucks', () => {
    expect(ids('star')[0]).toBe('starbucks');
  });

  it('ignores apostrophes and spaces: mcdonalds, mcdonald s, mc donalds', () => {
    expect(ids('mcdonalds')[0]).toBe('mcdonalds');
    expect(ids("mcdonald's")[0]).toBe('mcdonalds');
    expect(ids('mc donalds')[0]).toBe('mcdonalds');
    expect(ids('star bucks')[0]).toBe('starbucks');
  });

  it('finds aliases and nicknames: mcd, maccas, sbux, amzn, iphone, trader joes', () => {
    expect(ids('mcd')[0]).toBe('mcdonalds');
    expect(ids('maccas')[0]).toBe('mcdonalds');
    expect(ids('sbux')[0]).toBe('starbucks');
    expect(ids('amzn')[0]).toBe('amazon');
    expect(ids('iphone')[0]).toBe('apple');
    expect(ids('macbook')[0]).toBe('apple');
    expect(ids('trader joes')[0]).toBe('traderjoes');
    expect(ids('at&t')[0]).toBe('att');
  });

  it('ranks a name prefix above an alias that merely equals the query', () => {
    // "coffee" is a Starbucks alias and the start of "Coffee shop": the place named Coffee wins.
    const list = ids('coffee');
    expect(list[0]).toBe('coffee-shop');
    expect(list).toContain('starbucks');
  });

  it('matches word starts and substrings: bell, depot, hole', () => {
    expect(ids('bell')[0]).toBe('tacobell');
    expect(ids('depot')[0]).toBe('homedepot');
    expect(ids('foods')[0]).toBe('wholefoods');
    expect(ids('hole')).toContain('wholefoods');
  });

  it('is typo tolerant: grob finds Grocery run, starbcks finds Starbucks', () => {
    expect(ids('grob')[0]).toBe('grocery-run');
    expect(ids('starbcks')[0]).toBe('starbucks');
    expect(ids('netflx')).toContain('netflix');
  });

  it('returns nothing for gibberish', () => {
    expect(ids('zzzz')).toEqual([]);
    expect(ids('qxjv')).toEqual([]);
  });

  it('caps the result at the limit (8 by default) and keeps order stable', () => {
    expect(searchMerchants('a').length).toBeLessThanOrEqual(8);
    expect(searchMerchants('s', { limit: 3 })).toHaveLength(3);
    expect(ids('pharmacy')).toEqual(ids('pharmacy'));
  });

  it('prefers places the person already uses when matches are otherwise equal', () => {
    const recent = [
      { category: 'dining', note: 'Dunkin’' },
      { category: 'dining', note: "Dunkin'" },
    ];
    const plain = ids('coffee');
    const mine = ids('coffee', { recent });
    expect(mine.indexOf('dunkin')).toBeLessThan(mine.indexOf('starbucks'));
    expect(plain.indexOf('starbucks')).toBeLessThan(plain.indexOf('dunkin'));
  });
});

describe('empty query', () => {
  it('lists frequent places first, then popular ones in rank order', () => {
    const recent = [
      { category: 'transport', note: 'Lyft' },
      { category: 'shopping', note: 'Apple · airpods' },
      { category: 'transport', note: 'Lyft' },
      { category: 'other', note: 'rent check' },
      { category: 'dining', note: null },
    ];
    const list = ids('', { recent, limit: 8 });
    // Lyft twice, then Apple and Rent once each (Apple is the more popular), then the popular places.
    expect(list.slice(0, 3)).toEqual(['lyft', 'apple', 'rent']);
    expect(new Set(list).size).toBe(list.length);
    const rest = list.slice(3);
    const ranks = rest.map((id) => merchantById(id)!.rank);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(list).toHaveLength(8);
  });

  it('is just the popular order with no history', () => {
    expect(ids('')).toEqual(popularMerchants(8).map((m) => m.id));
    expect(ids('')[0]).toBe('starbucks');
  });
});

describe('frequentMerchants', () => {
  it('counts by merchant, breaks ties by popularity, and skips unknown notes', () => {
    const recent = [
      { category: 'dining', note: 'Chipotle' },
      { category: 'dining', note: 'Starbucks' },
      { category: 'dining', note: 'Chipotle' },
      { category: 'other', note: 'Dave' },
    ];
    expect(frequentMerchants(recent).map((m) => m.id)).toEqual(['chipotle', 'starbucks']);
    expect(frequentMerchants([])).toEqual([]);
  });
});

describe('matchMerchantByNote', () => {
  it('accepts a bare name, "Name · note", and a note that starts with the name', () => {
    expect(matchMerchantByNote('Apple')?.id).toBe('apple');
    expect(matchMerchantByNote('Apple · airpods for mum')?.id).toBe('apple');
    expect(matchMerchantByNote('Apple Store pickup')?.id).toBe('apple');
    expect(matchMerchantByNote("mcdonald's")?.id).toBe('mcdonalds');
    expect(matchMerchantByNote('STARBUCKS #1432 SEATTLE')?.id).toBe('starbucks');
  });

  it('matches unique aliases but not shared ones', () => {
    expect(matchMerchantByNote('sbux')?.id).toBe('starbucks');
    expect(matchMerchantByNote('coffee')).toBeNull();
  });

  it('returns null for empty, unknown and merely similar notes', () => {
    expect(matchMerchantByNote('')).toBeNull();
    expect(matchMerchantByNote(null)).toBeNull();
    expect(matchMerchantByNote(undefined, 'dining')).toBeNull();
    expect(matchMerchantByNote('Dave dinner')).toBeNull();
    expect(matchMerchantByNote('Applesauce')).toBeNull();
  });
});

describe('highlightParts', () => {
  it('splits the matched part out', () => {
    expect(highlightParts('Apple', 'app')).toEqual([{ text: 'App', hit: true }, { text: 'le', hit: false }]);
    expect(highlightParts('Trader Joe’s', 'joe')).toEqual([
      { text: 'Trader ', hit: false },
      { text: 'Joe', hit: true },
      { text: '’s', hit: false },
    ]);
  });

  it('matches through an apostrophe and falls back to one plain part', () => {
    const parts = highlightParts("McDonald's", 'mcdonalds');
    expect(parts.filter((p) => p.hit).map((p) => p.text).join('')).toBe("McDonald's");
    expect(highlightParts('Apple', 'zzz')).toEqual([{ text: 'Apple', hit: false }]);
    expect(highlightParts('Apple', '')).toEqual([{ text: 'Apple', hit: false }]);
  });
});

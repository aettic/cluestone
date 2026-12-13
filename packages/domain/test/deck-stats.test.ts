import { describe, expect, it } from 'vitest';

import {
  averageManaValue,
  costSymbols,
  deckColorIdentity,
  mainCount,
  manaBucket,
  manaStats,
  matchesCostFilter,
  pipShares,
  primaryCardType,
  sectionCounts,
  statusCounts,
} from '../src';
import { card } from './helpers';

describe('primaryCardType', () => {
  it('reads the main type of the first face', () => {
    expect(primaryCardType('Legendary Creature — Elder Demon')).toBe('Creature');
    expect(primaryCardType('Basic Land — Forest')).toBe('Land');
    expect(primaryCardType('Instant // Sorcery')).toBe('Instant');
    expect(primaryCardType('Land // Creature — Elf')).toBe('Land');
    expect(primaryCardType(undefined)).toBe('Unknown type');
  });
});

describe('card counts', () => {
  const cards = [
    card({ name: 'Valgavoth' }, { commander: true }),
    card({ name: 'Mountain', typeLine: 'Basic Land — Mountain' }, { quantity: 30 }),
    card({ name: 'Maybe' }, { section: 'maybeboard', quantity: 2 }),
    card({ name: 'Treasure' }, { section: 'tokens', quantity: 5 }),
  ];

  it('counts the main section including commanders', () => {
    expect(mainCount(cards)).toBe(31);
  });

  it('counts tokens and maybeboard separately', () => {
    expect(sectionCounts(cards)).toEqual({ main: 31, maybeboard: 2, tokens: 5 });
  });
});

describe('mana curve and average', () => {
  it('buckets by floor(mana value) capped at 8 and skips lands', () => {
    expect(manaBucket({ name: 'a', manaValue: 2.5 })).toBe(2);
    expect(manaBucket({ name: 'a', manaValue: 15 })).toBe(8);
    expect(manaBucket({ name: 'a', manaValue: 0, typeLine: 'Land' })).toBeUndefined();
    expect(manaBucket({ name: 'a' })).toBeUndefined();
  });

  it('builds the curve, includes commanders, and reports missing values', () => {
    const stats = manaStats([
      card({ name: 'Commander', manaValue: 4, manaCost: '{2}{B}{R}' }, { commander: true }),
      card({ name: 'Signet', manaValue: 2, manaCost: '{2}' }, { quantity: 2 }),
      card({ name: 'Unknown' }),
      card({ name: 'Swamp', typeLine: 'Basic Land — Swamp', manaValue: 0, manaCost: '' }, { quantity: 10 }),
      card({ name: 'Maybe', manaValue: 7, manaCost: '{7}' }, { section: 'maybeboard' }),
    ]);
    expect(stats.curve).toEqual([0, 0, 2, 0, 1, 0, 0, 0, 0]);
    expect(stats.counted).toBe(3);
    expect(stats.manaTotal).toBe(8);
    expect(stats.missing).toBe(1);
    expect(averageManaValue(stats)).toBe(2.67);
  });

  it('shows no average without known mana values', () => {
    expect(averageManaValue({ manaTotal: 0, counted: 0 })).toBeUndefined();
  });
});

describe('pips', () => {
  it('splits hybrid symbols', () => {
    expect(costSymbols('{W/U}{2}{C}')).toEqual([['W', 'U'], ['2'], ['C']]);
  });

  it('counts each color letter once per copy; generic and X add nothing', () => {
    const { pips } = manaStats([
      card({ name: 'Hybrid', manaValue: 1, manaCost: '{W/U}' }, { quantity: 2 }),
      card({ name: 'Eldrazi', manaValue: 4, manaCost: '{X}{2}{C}' }),
    ]);
    expect(pips).toEqual({ W: 2, U: 2, B: 0, R: 0, G: 0, C: 1 });
    expect(pipShares(pips)).toEqual({ W: 0.4, U: 0.4, B: 0, R: 0, G: 0, C: 0.2 });
    expect(pipShares({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 })).toEqual({});
  });
});

describe('matchesCostFilter', () => {
  const red = { name: 'Bolt', manaCost: '{R}' };
  const generic = { name: 'Signet', manaCost: '{2}' };
  const colorless = { name: 'Eldrazi', manaCost: '{3}{C}' };
  const land = { name: 'Forest', typeLine: 'Basic Land — Forest' };

  it('shows everything with no filter', () => {
    for (const info of [red, generic, colorless, land]) expect(matchesCostFilter(info, [])).toBe(true);
  });

  it('matches colored costs by any of their colors', () => {
    expect(matchesCostFilter(red, ['R'])).toBe(true);
    expect(matchesCostFilter(red, ['G'])).toBe(false);
    expect(matchesCostFilter({ name: 'Hybrid', manaCost: '{R/G}' }, ['G'])).toBe(true);
  });

  it('only shows explicit colorless costs under the colorless filter (app rule)', () => {
    expect(matchesCostFilter(colorless, ['R'])).toBe(false);
    expect(matchesCostFilter(colorless, ['C'])).toBe(true);
    expect(matchesCostFilter(red, ['C'])).toBe(false);
  });

  it('keeps generic-only costs under any filter, as in the plugin', () => {
    expect(matchesCostFilter(generic, ['W'])).toBe(true);
    expect(matchesCostFilter(generic, ['C'])).toBe(true);
  });

  it('never matches lands when filtering', () => {
    expect(matchesCostFilter(land, ['G'])).toBe(false);
  });
});

describe('statusCounts', () => {
  it('sums quantities per status, game changers and untagged copies', () => {
    const result = statusCounts([
      card({ name: 'A' }, { quantity: 2, statuses: ['owned', 'possible-cut'] }),
      card({ name: 'B', gameChanger: true }, { statuses: ['proxy', 'proxy'] }),
      card({ name: 'C' }, { quantity: 3 }),
      card({ name: 'D' }, { section: 'maybeboard', statuses: ['owned'] }),
    ]);
    expect(Object.fromEntries(result.counts)).toEqual({ owned: 2, 'possible-cut': 2, proxy: 1 });
    expect(result.gameChanger).toBe(1);
    expect(result.untagged).toBe(3);
  });
});

describe('deckColorIdentity', () => {
  it('unions commander identities in WUBRG order', () => {
    const cards = [
      card({ name: 'Partner A', colorIdentity: ['R', 'W'] }, { commander: true }),
      card({ name: 'Partner B', colorIdentity: ['U'] }, { commander: true }),
      card({ name: 'Not a commander', colorIdentity: ['G'] }),
    ];
    expect(deckColorIdentity(cards)).toEqual(['W', 'U', 'R']);
  });

  it('gives an empty identity for a colorless commander', () => {
    expect(deckColorIdentity([card({ name: 'Kozilek', colorIdentity: [] }, { commander: true })])).toEqual([]);
  });

  it('keeps the previous identity when a commander is unknown', () => {
    expect(deckColorIdentity([card({ name: 'Unknown' }, { commander: true })], ['B'])).toEqual(['B']);
    expect(deckColorIdentity([card({ name: 'Unknown' }, { commander: true })])).toBeUndefined();
  });
});

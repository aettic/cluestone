import { describe, expect, it } from 'vitest';

import { type DeckCard, manaProduction, producedColors } from '../src';

const colors = (typeLine: string, oracleText = '') => [...producedColors({ typeLine, oracleText })].sort();

describe('mana production', () => {
  it('reads basic land types and Add text', () => {
    expect(colors('Basic Land — Swamp')).toEqual(['B']);
    expect(colors('Land — Swamp Mountain', '({T}: Add {B} or {R}.)')).toEqual(['B', 'R']);
    expect(colors('Artifact', '{T}: Add {C}{C}.')).toEqual(['C']);
    expect(colors('Artifact', '{T}: Add one mana of any color.')).toEqual([]);
    expect([...producedColors({ typeLine: 'Artifact', oracleText: "{T}: Add one mana of any color in your commander's color identity." }, ['B', 'R'])].sort()).toEqual(['B', 'R']);
    expect(colors('Instant', 'Destroy target creature.')).toEqual([]);
    expect(colors('Land', '{T}: Add {C}.\n{2}{G}, {T}: Add {G}{G}.')).toEqual(['C', 'G']);
  });

  it('counts copies in the main section only', () => {
    const cards: DeckCard[] = [
      { card: { name: 'Swamp', typeLine: 'Basic Land — Swamp' }, quantity: 10, section: 'main', commander: false },
      { card: { name: 'Sol Ring', typeLine: 'Artifact', oracleText: '{T}: Add {C}{C}.' }, quantity: 1, section: 'main', commander: false },
      { card: { name: 'Mountain', typeLine: 'Basic Land — Mountain' }, quantity: 3, section: 'maybeboard', commander: false },
    ];
    expect(manaProduction(cards)).toEqual({ W: 0, U: 0, B: 10, R: 0, G: 0, C: 1 });
  });
});

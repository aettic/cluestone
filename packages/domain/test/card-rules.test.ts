import { describe, expect, it } from 'vitest';

import { parseCardRules, splitRulesLine } from '../src';

describe('parseCardRules', () => {
  it('splits a creature into cost, type, rules and power/toughness', () => {
    const text = 'Valgavoth, Harrower of Souls {2}{B}{R}\nLegendary Creature — Elder Demon\nFlying\nWard—Pay 2 life.\n4/4';
    expect(parseCardRules(text, 'Valgavoth, Harrower of Souls')).toEqual([
      {
        name: 'Valgavoth, Harrower of Souls',
        cost: '{2}{B}{R}',
        type: 'Legendary Creature — Elder Demon',
        rules: ['Flying', 'Ward—Pay 2 life.'],
        stats: '4/4',
      },
    ]);
  });

  it('keeps each face of a double-faced card, and lands with no cost', () => {
    const text = 'Front {1}{G}\nCreature — Elf\nAdd {G}.\n1/1\n\nBack\nLand\n{T}: Add {G}.';
    const faces = parseCardRules(text, 'Front // Back');
    expect(faces.map((face) => [face.name, face.cost, face.stats])).toEqual([
      ['Front', '{1}{G}', '1/1'],
      ['Back', '', undefined],
    ]);
  });

  it('gives nothing for a card with no text', () => {
    expect(parseCardRules(undefined, 'Card')).toEqual([]);
  });
});

describe('splitRulesLine', () => {
  it('pulls out symbols and marks reminder text', () => {
    expect(splitRulesLine('{T}: Add {W/U}. (It taps.)')).toEqual([
      { kind: 'symbol', symbol: 'T' },
      { kind: 'text', text: ': Add ', reminder: false },
      { kind: 'symbol', symbol: 'W/U' },
      { kind: 'text', text: '. ', reminder: false },
      { kind: 'text', text: '(It taps.)', reminder: true },
    ]);
  });
});

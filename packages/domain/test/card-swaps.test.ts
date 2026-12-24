import { describe, expect, it } from 'vitest';

import { type SwapCard, chooseSwap, pairSwaps } from '../src/card-swaps';

const card = (name: string, typeLine: string, manaValue: number, roles: string[] = [], more: Partial<SwapCard> = {}): SwapCard => ({
  key: name,
  name,
  typeLine,
  manaValue,
  copies: 1,
  roles: new Set(roles),
  ...more,
});
const shown = (result: ReturnType<typeof pairSwaps>) => result.swaps.map((swap) => `${swap.out} > ${swap.in}${swap.copies > 1 ? ` x${swap.copies}` : ''}`);

const murder = card('Murder', 'Instant', 3, ['removal']);
const signet = card('Arcane Signet', 'Artifact', 2, ['ramp']);
const swamp = card('Swamp', 'Basic Land — Swamp', 0);
const doom = card('Infernal Grasp', 'Instant', 2, ['removal']);
const growth = card('Rampant Growth', 'Sorcery', 2, ['ramp']);
const tower = card('Command Tower', 'Land', 0);

describe('pairSwaps', () => {
  it('pairs cards of the same type and mana value, and lands with lands', () => {
    expect(shown(pairSwaps([murder, signet, swamp], [tower, growth, doom]))).toEqual(['Murder > Infernal Grasp', 'Arcane Signet > Rampant Growth', 'Swamp > Command Tower']);
  });

  it('goes by type and mana value first, then by role', () => {
    const cheap = card('Cheap', 'Creature — Elf', 1, ['ramp']);
    const big = card('Big', 'Creature — Beast', 6, ['draw']);
    const small = card('Small', 'Creature — Bird', 1, ['draw']);
    const large = card('Large', 'Creature — Wurm', 6, ['ramp']);
    expect(shown(pairSwaps([cheap, big], [large, small]))).toEqual(['Cheap > Small', 'Big > Large']);
    const rock = card('Rock', 'Artifact', 2, ['ramp']);
    const sword = card('Sword', 'Artifact', 2, ['protection']);
    expect(shown(pairSwaps([signet], [sword, rock]))).toEqual(['Arcane Signet > Rock']);
  });

  it('pairs a commander with the new commander', () => {
    const old = card('Old', 'Legendary Creature — Elf', 3, ['ramp'], { commander: true });
    const next = card('Next', 'Legendary Creature — Demon', 7, [], { commander: true });
    const elf = card('Elf', 'Creature — Elf', 3, ['ramp']);
    expect(shown(pairSwaps([old, murder], [elf, next]))).toEqual(['Old > Next', 'Murder > Elf']);
  });

  it('counts copies, and leaves over what has no counterpart', () => {
    const result = pairSwaps([{ ...swamp, copies: 3 }], [{ ...tower, copies: 1 }]);
    expect(shown(result)).toEqual(['Swamp > Command Tower']);
    expect([...result.onlyOut]).toEqual([['Swamp', 2]]);
    expect(result.onlyIn.size).toBe(0);
  });

  it('keeps to what the player says and guesses the rest', () => {
    const result = pairSwaps([murder, signet], [growth, doom], [{ out: 'Murder', in: 'Rampant Growth' }, { out: 'Murder', in: 'Not here' }]);
    expect(shown(result)).toEqual(['Murder > Rampant Growth', 'Arcane Signet > Infernal Grasp']);
    expect(result.swaps.map((swap) => swap.chosen)).toEqual([true, false]);
  });

  it('leaves a card alone when the player says nothing replaced it', () => {
    const result = pairSwaps([murder, signet], [growth, doom], [{ out: 'Murder', in: null }]);
    expect(shown(result)).toEqual(['Arcane Signet > Rampant Growth']);
    expect([...result.onlyOut.keys()]).toEqual(['Murder']);
    expect([...result.onlyIn.keys()]).toEqual(['Infernal Grasp']);
  });
});

describe('chooseSwap', () => {
  const one = { out: 1, in: 1 };
  it('drops the choices a new one contradicts', () => {
    const before = [{ out: 'a', in: 'x' }, { out: 'b', in: 'y' }, { out: 'c', in: 'z' }];
    expect(chooseSwap(before, { out: 'a', in: 'y' }, one)).toEqual([{ out: 'a', in: 'y' }, { out: 'c', in: 'z' }]);
    expect(chooseSwap(before, { out: 'a', in: null }, one)).toEqual([{ out: 'a', in: null }, { out: 'b', in: 'y' }, { out: 'c', in: 'z' }]);
  });

  it('keeps the other pairs of a card with several copies', () => {
    const before = [{ out: 'Island', in: 'x' }, { out: 'Island', in: 'y' }];
    expect(chooseSwap(before, { out: 'Island', in: 'z' }, { out: 3, in: 1 }, { out: 'Island', in: 'x' })).toEqual([{ out: 'Island', in: 'z' }, { out: 'Island', in: 'y' }]);
  });
});

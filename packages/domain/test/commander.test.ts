import { describe, expect, it } from 'vitest';

import { canBeCommander, choosesBackground, isBackground } from '../src';

describe('commander eligibility', () => {
  it('lets a Background be a commander', () => {
    const criminalPast = { typeLine: 'Legendary Enchantment — Background', oracleText: 'Commander creatures you own have menace.' };
    expect(isBackground(criminalPast)).toBe(true);
    expect(canBeCommander(criminalPast)).toBe(true);
  });

  it('still needs a legendary creature or its own text for everything else', () => {
    expect(canBeCommander({ typeLine: 'Legendary Creature — Elder Demon', oracleText: '' })).toBe(true);
    expect(canBeCommander({ typeLine: 'Enchantment', oracleText: 'Draw a card.' })).toBe(false);
    expect(canBeCommander({ typeLine: 'Legendary Planeswalker — Test', oracleText: 'Test can be your commander.' })).toBe(true);
    expect(isBackground({ typeLine: 'Legendary Creature — Human Background Fan' })).toBe(false);
  });

  it('knows which commanders can choose a Background', () => {
    expect(choosesBackground({ oracleText: 'Menace\nChoose a Background (You can have a Background as a second commander.)' })).toBe(true);
    expect(choosesBackground({ oracleText: 'Partner' })).toBe(false);
  });
});

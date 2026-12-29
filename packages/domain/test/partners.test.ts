import { describe, expect, it } from 'vitest';

import { commanderWarnings, companionCheck, pairingAbilities, pairingProblem } from '../src';
import { card } from './helpers';

const legend = (name: string, oracleText: string, extra = {}) => ({ name, typeLine: 'Legendary Creature — Human', oracleText, ...extra });

describe('pairing', () => {
  it('reads each kind of pairing ability', () => {
    expect(pairingAbilities({ oracleText: 'Partner (You can have two commanders if both have partner.)' })).toEqual([{ kind: 'partner' }]);
    expect(pairingAbilities({ oracleText: 'Partner with Pir, Imaginative Rascal (When this enters...)' })).toEqual([{ kind: 'partnerWith', name: 'pir, imaginative rascal' }]);
    expect(pairingAbilities({ oracleText: 'Partner—Character select (You can have two commanders if both have this.)' })).toEqual([{ kind: 'variant', variant: 'character select' }]);
    expect(pairingAbilities({ oracleText: 'Friends forever (You can have two commanders if both have friends forever.)' })).toEqual([{ kind: 'variant', variant: 'friends forever' }]);
    expect(pairingAbilities({ oracleText: 'Choose a Background' })).toEqual([{ kind: 'background' }]);
    expect(pairingAbilities({ oracleText: 'Doctor’s companion (You can have two commanders if the other is the Doctor.)' })).toEqual([{ kind: 'doctorsCompanion' }]);
  });

  it('pairs plain Partner, named partners, variants, Backgrounds and Doctors', () => {
    expect(pairingProblem(legend('A', 'Partner'), legend('B', 'Partner'))).toBeUndefined();
    expect(pairingProblem(legend('A', 'Partner'), legend('B', 'Partner with C'))).toBeDefined();
    expect(pairingProblem(legend('Pir, Imaginative Rascal', 'Partner with Toothy, Imaginary Friend'), legend('Toothy, Imaginary Friend', 'Partner with Pir, Imaginative Rascal'))).toBeUndefined();
    expect(pairingProblem(legend('A', 'Partner—Survivors'), legend('B', 'Partner—Survivors'))).toBeUndefined();
    expect(pairingProblem(legend('A', 'Partner—Survivors'), legend('B', 'Partner—Father & son'))).toBeDefined();
    expect(pairingProblem(legend('A', 'Choose a Background'), { name: 'Bg', typeLine: 'Legendary Enchantment — Background', oracleText: '' })).toBeUndefined();
    expect(pairingProblem(legend('A', 'Doctor’s companion'), { name: 'Doc', typeLine: 'Legendary Creature — Time Lord Doctor' })).toBeUndefined();
    expect(pairingProblem(legend('A', ''), legend('B', ''))).toBeDefined();
  });

  it('flags the second commander when two commanders do not pair', () => {
    const first = card(legend('First', 'Flying'), { commander: true });
    const second = card(legend('Second', 'Flying'), { commander: true });
    const warnings = commanderWarnings([first, second]);
    expect(warnings.has(first)).toBe(false);
    expect(warnings.get(second)).toMatch(/Can’t be a second commander with First/);
    expect(commanderWarnings([first, second], second).get(first)).toMatch(/Can’t be a second commander with Second/);
  });
});

describe('companionCheck', () => {
  const lurrus = { name: 'Lurrus of the Dream-Den', typeLine: 'Legendary Creature — Cat Nightmare', oracleText: 'Companion — Each permanent card in your starting deck has mana value 2 or less.', colorIdentity: ['W', 'B'] };
  const cheap = { name: 'Ornithopter', typeLine: 'Artifact Creature — Thopter', manaValue: 0 };
  const pricey = { name: 'Big Thing', typeLine: 'Creature — Giant', manaValue: 6 };

  it('checks a deck condition and color identity', () => {
    expect(companionCheck(lurrus, [{ name: 'Cmd', colorIdentity: ['W', 'B'] }], [cheap]).problems).toEqual([]);
    const result = companionCheck(lurrus, [{ name: 'Cmd', colorIdentity: ['W', 'B'] }], [cheap, pricey]);
    expect(result.problems[0]).toMatch(/Big Thing/);
    expect(companionCheck(lurrus, [{ name: 'Cmd', colorIdentity: ['W'] }], [cheap]).problems).toEqual(['Color identity isn’t within the commander’s']);
  });

  it('always flags Lutri, which is banned as a companion', () => {
    const lutri = { name: 'Lutri, the Spellchaser', oracleText: 'Companion — Each nonland card in your starting deck has a different name.', colorIdentity: ['U', 'R'] };
    expect(companionCheck(lutri, [], []).problems[0]).toMatch(/Banned as a companion/);
  });

  it('rejects cards without the Companion ability and says when it cannot check', () => {
    expect(companionCheck(cheap, [], []).problems).toEqual(['Doesn’t have the Companion ability']);
    const unknown = { name: 'New Companion, Whoever', oracleText: 'Companion — Something new.' };
    expect(companionCheck(unknown, [], []).unchecked).toMatch(/Couldn’t check/);
  });
});

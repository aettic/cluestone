import { describe, expect, it } from 'vitest';

import { commanderWarnings, copyLimit } from '../src';
import { card } from './helpers';

describe('copyLimit', () => {
  it('allows any number of basic lands', () => {
    expect(copyLimit({ name: 'Forest', typeLine: 'Basic Land — Forest' })).toBe(Infinity);
    expect(copyLimit({ name: 'Snow-Covered Forest', typeLine: 'Basic Snow Land — Forest' })).toBe(Infinity);
  });

  it('reads "any number" and "up to" rules text', () => {
    expect(
      copyLimit({ name: 'Relentless Rats', oracleText: 'A deck can have any number of cards named Relentless Rats.' }),
    ).toBe(Infinity);
    expect(
      copyLimit({ name: 'Seven Dwarves', oracleText: 'Other text.\nA deck can have up to seven cards named Seven Dwarves.' }),
    ).toBe(7);
    expect(copyLimit({ name: 'Nazgûl', oracleText: 'A deck can have up to 9 cards named Nazgûl.' })).toBe(9);
  });

  it('ignores rules text about another card', () => {
    expect(copyLimit({ name: 'Other', oracleText: 'A deck can have any number of cards named Relentless Rats.' })).toBe(1);
  });

  it('defaults to one copy', () => {
    expect(copyLimit({ name: 'Sol Ring', typeLine: 'Artifact' })).toBe(1);
  });
});

describe('commanderWarnings', () => {
  it('flags banned and not legal cards', () => {
    const banned = card({ name: 'Mana Crypt', commanderLegality: 'banned' });
    const notLegal = card({ name: 'Silver Border', commanderLegality: 'not_legal' });
    const fine = card({ name: 'Sol Ring', commanderLegality: 'legal' });
    const warnings = commanderWarnings([banned, notLegal, fine]);
    expect(warnings.get(banned)).toBe('Banned in Commander');
    expect(warnings.get(notLegal)).toBe('Not legal in Commander');
    expect(warnings.has(fine)).toBe(false);
  });

  it('groups printings by Oracle ID, falling back to name', () => {
    const first = card({ name: 'Sol Ring', oracleId: 'sol' });
    const second = card({ name: 'Sol Ring' });
    const warnings = commanderWarnings([first, second]);
    expect(warnings.get(first)).toBe('Commander copy limit exceeded (2/1)');
    expect(warnings.get(second)).toBe('Commander copy limit exceeded (2/1)');
  });

  it('respects copy limits and ignores the maybeboard', () => {
    const rats = card(
      { name: 'Relentless Rats', oracleText: 'A deck can have any number of cards named Relentless Rats.' },
      { quantity: 25 },
    );
    const main = card({ name: 'Sol Ring' });
    const maybe = card({ name: 'Sol Ring' }, { section: 'maybeboard' });
    expect(commanderWarnings([rats, main, maybe]).size).toBe(0);
  });

  it('joins several reasons', () => {
    const entry = card({ name: 'Mana Crypt', commanderLegality: 'banned' }, { quantity: 2 });
    expect(commanderWarnings([entry]).get(entry)).toBe('Banned in Commander · Commander copy limit exceeded (2/1)');
  });

  it('flags restricted cards but not Game Changers', () => {
    const restricted = card({ name: 'Odd Card', commanderLegality: 'restricted' });
    const changer = card({ name: 'Rhystic Study', commanderLegality: 'legal', gameChanger: true });
    const warnings = commanderWarnings([restricted, changer]);
    expect(warnings.get(restricted)).toBe('Restricted in Commander');
    expect(warnings.has(changer)).toBe(false);
  });

  it('flags commanders that cannot lead a deck, and more than two commanders', () => {
    const plain = card({ name: 'Sol Ring', typeLine: 'Artifact' }, { commander: true });
    const legend = card({ name: 'Atraxa', typeLine: 'Legendary Creature — Phyrexian Angel' }, { commander: true });
    expect(commanderWarnings([plain, legend]).get(plain)).toBe('Can’t be a commander');
    expect(commanderWarnings([plain, legend]).has(legend)).toBe(false);
    const extras = [1, 2, 3].map((n) => card({ name: `Legend ${n}`, typeLine: 'Legendary Creature — Elf' }, { commander: true }));
    expect(commanderWarnings(extras).get(extras[0]!)).toBe('Too many commanders (3)');
  });
});

import { describe, expect, it } from 'vitest';

import { type ExportCard, exportDeckText, parseDeckList } from '../src';

describe('parseDeckList', () => {
  it('reads every ^label,color^ on a line, as the plugin exports them', () => {
    const { rows, issues } = parseDeckList(
      '1x Arcane Signet (tdc) 105 [Ramp] ^Owned,#388456^ ^Proxy,#b95616^ ^Missing,#bd4450^ ^Ordered,#258495^ ^Contender,#8058b0^ ^Possible cut,#73336f^',
    );
    expect(issues).toEqual([]);
    expect(rows[0]?.roles).toEqual(['Ramp']);
    expect(rows[0]?.statuses).toEqual(['Owned', 'Proxy', 'Missing', 'Ordered', 'Contender', 'Possible cut']);
  });

  it('reads [categories] as roles and ^labels^ as statuses', () => {
    const { rows, issues } = parseDeckList(
      [
        "1x Akroma's Will (m3c) 165 [Finisher, Protection]",
        '1x Example Card (set) 123 *F* [Example role] ^Owned,#388456^',
        '1x Valgavoth, Harrower of Souls (dsc) 6 [Commander{top}]',
        '1 Ponder [Maybeboard{noDeck}{noPrice},Draw]',
      ].join('\n'),
    );
    expect(issues).toEqual([]);
    expect(
      rows.map(({ name, set, collectorNumber, finish, section, commander, roles, statuses }) => ({
        name,
        set,
        collectorNumber,
        finish,
        section,
        commander,
        roles,
        statuses,
      })),
    ).toEqual([
      {
        name: "Akroma's Will",
        set: 'm3c',
        collectorNumber: '165',
        finish: 'nonfoil',
        section: 'main',
        commander: false,
        roles: ['Finisher', 'Protection'],
        statuses: [],
      },
      {
        name: 'Example Card',
        set: 'set',
        collectorNumber: '123',
        finish: 'foil',
        section: 'main',
        commander: false,
        roles: ['Example role'],
        statuses: ['Owned'],
      },
      {
        name: 'Valgavoth, Harrower of Souls',
        set: 'dsc',
        collectorNumber: '6',
        finish: 'nonfoil',
        section: 'main',
        commander: true,
        roles: [],
        statuses: [],
      },
      {
        name: 'Ponder',
        set: undefined,
        collectorNumber: undefined,
        finish: 'nonfoil',
        section: 'maybeboard',
        commander: false,
        roles: ['Draw'],
        statuses: [],
      },
    ]);
  });

  it('reads plugin, Moxfield, Arena and plain lines', () => {
    const { rows, issues } = parseDeckList(
      ['1x Sol Ring (c21) 263 *F*', '2 Island (UNF) 236', '1 Arcane Signet', 'Command Tower', '1x Foo (abc) 7a *E*\\'].join('\n'),
    );
    expect(issues).toEqual([]);
    expect(rows.map(({ name, quantity, set, collectorNumber, finish }) => [name, quantity, set, collectorNumber, finish])).toEqual([
      ['Sol Ring', 1, 'c21', '263', 'foil'],
      ['Island', 2, 'unf', '236', 'nonfoil'],
      ['Arcane Signet', 1, undefined, undefined, 'nonfoil'],
      ['Command Tower', 1, undefined, undefined, 'nonfoil'],
      ['Foo', 1, 'abc', '7a', 'etched'],
    ]);
  });

  it('follows section headers and skips comments', () => {
    const { rows } = parseDeckList(
      [
        'Commander',
        '1 Valgavoth, Harrower of Souls',
        '',
        '// Creatures (2)',
        '1 Sol Ring',
        'SIDEBOARD:',
        '1 Mana Crypt',
        'Tokens',
        '1 Treasure',
        '# note',
      ].join('\n'),
    );
    expect(rows.map(({ name, section, commander }) => [name, section, commander])).toEqual([
      ['Valgavoth, Harrower of Souls', 'main', true],
      ['Sol Ring', 'main', false],
      ['Mana Crypt', 'maybeboard', false],
      ['Treasure', 'tokens', false],
    ]);
  });

  it('keeps names with parentheses and reports unreadable lines', () => {
    const { rows, issues } = parseDeckList('0 Sol Ring\n1 Borrowing 100,000 Arrows');
    expect(issues.map((issue) => issue.line)).toEqual([1]);
    expect(rows[0]?.name).toBe('Borrowing 100,000 Arrows');
  });
});

describe('exportDeckText', () => {
  const cards: ExportCard[] = [
    {
      name: 'Sol Ring',
      quantity: 1,
      set: 'C21',
      collectorNumber: '263',
      finish: 'foil',
      section: 'main',
      commander: false,
      typeLine: 'Artifact',
      manaValue: 1,
    },
    {
      name: 'Valgavoth',
      quantity: 1,
      set: 'dsc',
      collectorNumber: '6',
      finish: 'nonfoil',
      section: 'main',
      commander: true,
      typeLine: 'Legendary Creature',
      manaValue: 4,
    },
    { name: 'Mana Crypt', quantity: 1, set: 'cmm', collectorNumber: '1', finish: 'etched', section: 'maybeboard', commander: false },
  ];
  const all = new Set(['quantity', 'set', 'number', 'finish'] as const);

  it('writes sections that import back the same', () => {
    const text = exportDeckText(cards, { fields: all, sort: 'type', headers: true });
    expect(text).toBe(
      [
        '## Commander',
        '1x Valgavoth (dsc) 6',
        '',
        '## Deck',
        '### Artifact',
        '1x Sol Ring (c21) 263 *F*',
        '',
        '## Maybeboard',
        '1x Mana Crypt (cmm) 1 *E*',
      ].join('\n'),
    );
    const back = parseDeckList(text).rows;
    expect(back.map(({ name, section, commander, finish }) => [name, section, commander, finish])).toEqual([
      ['Valgavoth', 'main', true, 'nonfoil'],
      ['Sol Ring', 'main', false, 'foil'],
      ['Mana Crypt', 'maybeboard', false, 'etched'],
    ]);
  });

  it('can leave out fields and headers', () => {
    expect(exportDeckText(cards, { fields: new Set(['quantity']), sort: 'name', headers: false })).toBe(
      '1x Valgavoth\n1x Sol Ring\n1x Mana Crypt',
    );
  });
});

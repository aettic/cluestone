import {
  type CardRoleIndex,
  type DeckCard,
  type Pip,
  averageManaValue,
  maxCurveBucket,
  manaProduction,
  manaStats,
  mainCards,
  pipCodes,
  primaryCardType,
  roleCounts,
  roleDefinitions,
  statusCounts,
} from '@cluestone/domain';

/** One measure of a revision, as a number per name, grouped under a heading. */
export interface Measures {
  [section: string]: Map<string, number>;
}

export interface MeasureChange {
  label: string;
  from: number;
  to: number;
}

const colorNames: Record<Pip, string> = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green', C: 'Colorless' };

/** The deck facts that can change from one revision to the next: card types, mana, Game Changers and roles. */
export function measureRevision(cards: readonly DeckCard[], identity: readonly string[], roleIndex?: CardRoleIndex): Measures {
  const types = new Map<string, number>();
  for (const { card, quantity, commander } of mainCards(cards)) {
    if (commander) continue;
    const type = card.typeLine ? primaryCardType(card.typeLine) : 'Unknown';
    types.set(type, (types.get(type) ?? 0) + quantity);
  }
  const stats = manaStats(cards);
  const cost = new Map<string, number>();
  stats.curve.forEach((count, value) => cost.set(`Mana value ${value === maxCurveBucket ? `${value}+` : value}`, count));
  cost.set('Average mana value', averageManaValue(stats) ?? 0);
  const pips = new Map(pipCodes.map((code) => [`${colorNames[code]} pips`, stats.pips[code]] as const));
  const made = manaProduction(cards, identity);
  const production = new Map(pipCodes.map((code) => [`Makes ${colorNames[code].toLowerCase()}`, made[code]] as const));
  const roles = new Map<string, number>();
  const labels = roleDefinitions(cards);
  for (const [id, count] of roleCounts(cards, roleIndex)) roles.set(labels.get(id) ?? id, count);
  return {
    'Card types': types,
    'Mana cost': new Map([...cost, ...pips]),
    'Mana production': production,
    Bracket: new Map([['Game Changers', statusCounts(cards).gameChanger]]),
    'Card roles': roles,
  };
}

/** The measures that differ between two revisions, by section; sections with no change are left out. */
export function compareMeasures(from: Measures, to: Measures): { section: string; changes: MeasureChange[] }[] {
  return Object.keys(from).flatMap((section) => {
    const before = from[section]!;
    const after = to[section]!;
    const changes = [...new Set([...before.keys(), ...after.keys()])].flatMap((label) => {
      const a = before.get(label) ?? 0;
      const b = after.get(label) ?? 0;
      return a === b ? [] : [{ label, from: a, to: b }];
    });
    return changes.length > 0 ? [{ section, changes }] : [];
  });
}

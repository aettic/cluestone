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
export function measureRevision(cards: readonly DeckCard[], identity: readonly string[], roleIndex?: CardRoleIndex, defineRoles: (cards: readonly DeckCard[]) => Map<string, string> = (list) => roleDefinitions(list)): Measures {
  const types = new Map<string, number>();
  for (const { card, quantity, commander } of mainCards(cards)) {
    if (commander) continue;
    const type = card.typeLine ? primaryCardType(card.typeLine) : 'Unknown';
    types.set(type, (types.get(type) ?? 0) + quantity);
  }
  const stats = manaStats(cards);
  const curve = new Map<string, number>();
  stats.curve.forEach((count, value) => curve.set(value === maxCurveBucket ? `${value}+` : String(value), count));
  const average = new Map([['Average mana value', averageManaValue(stats) ?? 0]]);
  const pips = new Map(pipCodes.map((code) => [colorNames[code], stats.pips[code]] as const));
  const made = manaProduction(cards, identity);
  const production = new Map(pipCodes.map((code) => [colorNames[code], made[code]] as const));
  const roles = new Map<string, number>();
  const labels = defineRoles(cards);
  for (const [id, count] of roleCounts(cards, roleIndex)) {
    const label = labels.get(id);
    if (label) roles.set(label, count);
  }
  return {
    'Card types': types,
    'Mana curve': curve,
    'Average mana value': average,
    'Color pips': pips,
    'Mana production': production,
    Bracket: new Map([['Game Changers', statusCounts(cards).gameChanger]]),
    'Card roles': roles,
  };
}

/** The measures that differ between two revisions, by section; sections with no change are left out unless `includeUnchanged` (one revision shown on its own). */
export function compareMeasures(from: Measures, to: Measures, includeUnchanged = false): { section: string; changes: MeasureChange[]; all: MeasureChange[] }[] {
  return Object.keys(from).flatMap((section) => {
    const before = from[section]!;
    const after = to[section]!;
    // Every item with a value in either revision (the curve keeps all its columns), and the ones that changed.
    const all = [...new Set([...before.keys(), ...after.keys()])]
      .map((label) => ({ label, from: before.get(label) ?? 0, to: after.get(label) ?? 0 }))
      .filter((row) => section === 'Mana curve' || row.from !== 0 || row.to !== 0);
    const changes = all.filter((row) => row.from !== row.to);
    // The curve and its average always show, so the comparison reads even when they match.
    return changes.length > 0 || includeUnchanged || section === 'Mana curve' || section === 'Average mana value' ? [{ section, changes, all }] : [];
  });
}

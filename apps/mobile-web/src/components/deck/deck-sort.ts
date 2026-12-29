import { manaBucket, maxCurveBucket, primaryCardType } from '@cluestone/domain';

import type { ListEntry } from '@/data/deck-list';

/** What the deck's cards are grouped by, and what orders them inside each group. */
export const sortKeys = ['type', 'name', 'mana', 'rarity'] as const;
export type SortKey = (typeof sortKeys)[number];

export interface DeckSort {
  /** Makes the groups (Creatures, Lands…). */
  primary: SortKey;
  /** Orders the cards inside each group. */
  secondary: SortKey;
  /** Each one runs backwards (Z to A, high to low, mythic to common). */
  primaryDescending: boolean;
  secondaryDescending: boolean;
}

/** The direction a kind of sort starts in: rarity from mythic down, as it always has; the rest in their natural order. */
export const startsDescending = (key: SortKey): boolean => key === 'rarity';

/** Type groups, then names inside them: how the list has always looked. */
export const defaultSort: DeckSort = { primary: 'type', secondary: 'name', primaryDescending: false, secondaryDescending: false };

export const sortLabels: Record<SortKey, string> = { type: 'Type', name: 'Card name', mana: 'Mana value', rarity: 'Rarity' };

/** Card types in the order the Deck List wireframe shows them. */
const typeOrder = ['Creature', 'Planeswalker', 'Battle', 'Artifact', 'Enchantment', 'Instant', 'Sorcery', 'Land'];
const typePlural: Record<string, string> = {
  Creature: 'Creatures',
  Planeswalker: 'Planeswalkers',
  Battle: 'Battles',
  Artifact: 'Artifacts',
  Enchantment: 'Enchantments',
  Instant: 'Instants',
  Sorcery: 'Sorceries',
  Land: 'Lands',
};
// Ascending runs from common up.
const rarityOrder = ['common', 'uncommon', 'rare', 'mythic', 'special', 'bonus'];
const rarityTitle: Record<string, string> = {
  mythic: 'Mythic rare',
  rare: 'Rare',
  uncommon: 'Uncommon',
  common: 'Common',
  special: 'Special',
  bonus: 'Bonus',
};

/**
 * Where a card falls in one kind of sort: `rank` orders the groups, `title` names one. `last` marks a card with
 * no value for it (still loading, no rarity cached yet, an unusual type): those stay at the end whichever way the sort runs.
 */
function placeOf(entry: ListEntry, key: SortKey): { id: string; rank: number; title: string; last: boolean } {
  const card = entry.card;
  switch (key) {
    case 'type': {
      const type = card ? primaryCardType(card.typeLine) : 'Loading';
      const at = typeOrder.indexOf(type);
      return { id: type, rank: Math.max(at, 0), title: typePlural[type] ?? type, last: at < 0 };
    }
    case 'name': {
      const letter = (card?.name ?? '').trim().charAt(0).toUpperCase();
      const id = /[A-Z]/.test(letter) ? letter : '#';
      return { id, rank: id.charCodeAt(0), title: id, last: id === '#' };
    }
    case 'mana': {
      const bucket = card ? manaBucket(card) : undefined;
      if (bucket === undefined) return { id: '?', rank: 0, title: 'No mana value', last: true };
      return { id: String(bucket), rank: bucket, title: `Mana value ${bucket === maxCurveBucket ? `${bucket}+` : bucket}`, last: false };
    }
    case 'rarity': {
      const rarity = card?.rarity ?? '';
      const at = rarityOrder.indexOf(rarity);
      return at < 0 ? { id: '?', rank: 0, title: 'Unknown rarity', last: true } : { id: rarity, rank: at, title: rarityTitle[rarity]!, last: false };
    }
  }
}

const byName = (a: ListEntry, b: ListEntry) => (a.card?.name ?? '').localeCompare(b.card?.name ?? '');

/** Orders two cards inside a group by a kind of sort (backwards if `descending`), then by name A to Z. Cards with no value go last. */
export function compareEntries(key: SortKey, a: ListEntry, b: ListEntry, descending = false): number {
  if (key === 'name') return (descending ? -1 : 1) * byName(a, b);
  const [x, y] = [placeOf(a, key), placeOf(b, key)];
  if (x.last !== y.last) return x.last ? 1 : -1;
  // Mana value compares the real number, so a 9 and a 12 stay in order inside the 8+ group.
  const [m, n] = key === 'mana' ? [a.card?.manaValue ?? 0, b.card?.manaValue ?? 0] : [x.rank, y.rank];
  return (descending ? n - m : m - n) || byName(a, b);
}

/** The groups a list of cards falls into under a primary sort, in order, each with its cards in the secondary order. */
export function sortIntoGroups(entries: readonly ListEntry[], sort: DeckSort): { id: string; title: string; entries: ListEntry[] }[] {
  const groups = new Map<string, { id: string; title: string; rank: number; last: boolean; entries: ListEntry[] }>();
  for (const entry of entries) {
    const place = placeOf(entry, sort.primary);
    const group = groups.get(place.id) ?? { ...place, entries: [] };
    group.entries.push(entry);
    groups.set(place.id, group);
  }
  const direction = sort.primaryDescending ? -1 : 1;
  return [...groups.values()]
    .sort((a, b) => (a.last === b.last ? direction * (a.rank - b.rank) || a.title.localeCompare(b.title) : a.last ? 1 : -1))
    .map((group) => ({
      id: group.id,
      title: group.title,
      entries: group.entries.sort((a, b) => compareEntries(sort.secondary, a, b, sort.secondaryDescending)),
    }));
}

/** A new primary sort starts in its own direction, and the secondary moves aside if it was the same kind. */
export function withPrimary(sort: DeckSort, primary: SortKey): DeckSort {
  if (sort.secondary !== primary) return { ...sort, primary, primaryDescending: startsDescending(primary) };
  const secondary: SortKey = primary === 'name' ? 'type' : 'name';
  return { ...sort, primary, primaryDescending: startsDescending(primary), secondary, secondaryDescending: startsDescending(secondary) };
}

export function withSecondary(sort: DeckSort, secondary: SortKey): DeckSort {
  return { ...sort, secondary, secondaryDescending: startsDescending(secondary) };
}

/** Whether the sort differs from how the list starts. */
export const isDefaultSort = (sort: DeckSort): boolean =>
  sort.primary === defaultSort.primary &&
  sort.secondary === defaultSort.secondary &&
  sort.primaryDescending === defaultSort.primaryDescending &&
  sort.secondaryDescending === defaultSort.secondaryDescending;

/** Reads a saved sort back, falling to the default for anything that isn't one. */
export function readSort(value: unknown): DeckSort {
  const record = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const key = (field: unknown, fallback: SortKey) => (sortKeys.includes(field as SortKey) ? (field as SortKey) : fallback);
  const primary = key(record.primary, defaultSort.primary);
  let secondary = key(record.secondary, defaultSort.secondary);
  if (secondary === primary) secondary = primary === 'name' ? 'type' : 'name';
  const flag = (field: unknown, key: SortKey) => (typeof field === 'boolean' ? field : startsDescending(key));
  return {
    primary,
    secondary,
    primaryDescending: flag(record.primaryDescending, primary),
    secondaryDescending: flag(record.secondaryDescending, secondary),
  };
}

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
}

/** Type groups, then names inside them: how the list has always looked. */
export const defaultSort: DeckSort = { primary: 'type', secondary: 'name' };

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
const rarityOrder = ['mythic', 'rare', 'uncommon', 'common', 'special', 'bonus'];
const rarityTitle: Record<string, string> = {
  mythic: 'Mythic rare',
  rare: 'Rare',
  uncommon: 'Uncommon',
  common: 'Common',
  special: 'Special',
  bonus: 'Bonus',
};

/** Where a card falls in one kind of sort: `rank` orders the groups, `title` names one. Cards still loading come last. */
function placeOf(entry: ListEntry, key: SortKey): { id: string; rank: number; title: string } {
  const card = entry.card;
  switch (key) {
    case 'type': {
      const type = card ? primaryCardType(card.typeLine) : 'Loading';
      const at = typeOrder.indexOf(type);
      return { id: type, rank: at < 0 ? typeOrder.length : at, title: typePlural[type] ?? type };
    }
    case 'name': {
      const letter = (card?.name ?? '').trim().charAt(0).toUpperCase();
      const id = /[A-Z]/.test(letter) ? letter : '#';
      return { id, rank: id === '#' ? 99 : id.charCodeAt(0), title: id };
    }
    case 'mana': {
      const bucket = card ? manaBucket(card) : undefined;
      if (bucket === undefined) return { id: '?', rank: 99, title: 'No mana value' };
      return { id: String(bucket), rank: bucket, title: `Mana value ${bucket === maxCurveBucket ? `${bucket}+` : bucket}` };
    }
    case 'rarity': {
      const rarity = card?.rarity ?? '';
      const at = rarityOrder.indexOf(rarity);
      return at < 0 ? { id: '?', rank: rarityOrder.length, title: 'Unknown rarity' } : { id: rarity, rank: at, title: rarityTitle[rarity]! };
    }
  }
}

const byName = (a: ListEntry, b: ListEntry) => (a.card?.name ?? '').localeCompare(b.card?.name ?? '');

/** Orders two cards inside a group by a kind of sort, then by name. */
export function compareEntries(key: SortKey, a: ListEntry, b: ListEntry): number {
  if (key === 'name') return byName(a, b);
  if (key === 'mana') return (a.card?.manaValue ?? Infinity) - (b.card?.manaValue ?? Infinity) || byName(a, b);
  return placeOf(a, key).rank - placeOf(b, key).rank || byName(a, b);
}

/** The groups a list of cards falls into under a primary sort, in order, each with its cards in the secondary order. */
export function sortIntoGroups(entries: readonly ListEntry[], sort: DeckSort): { id: string; title: string; entries: ListEntry[] }[] {
  const groups = new Map<string, { id: string; title: string; rank: number; entries: ListEntry[] }>();
  for (const entry of entries) {
    const place = placeOf(entry, sort.primary);
    const group = groups.get(place.id) ?? { ...place, entries: [] };
    group.entries.push(entry);
    groups.set(place.id, group);
  }
  return [...groups.values()]
    .sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title))
    .map((group) => ({ id: group.id, title: group.title, entries: group.entries.sort((a, b) => compareEntries(sort.secondary, a, b)) }));
}

/** A primary sort and the secondary that goes with it: the same kind twice is no use, so the secondary moves to another. */
export function withPrimary(sort: DeckSort, primary: SortKey): DeckSort {
  return { primary, secondary: sort.secondary === primary ? (primary === 'name' ? 'type' : 'name') : sort.secondary };
}

/** Reads a saved sort back, falling to the default for anything that isn't one. */
export function readSort(value: unknown): DeckSort {
  const record = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const key = (field: unknown, fallback: SortKey) => (sortKeys.includes(field as SortKey) ? (field as SortKey) : fallback);
  return withPrimary({ primary: defaultSort.primary, secondary: key(record.secondary, defaultSort.secondary) }, key(record.primary, defaultSort.primary));
}

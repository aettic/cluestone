/**
 * Collection statistics for the deck gallery, following docs/stats.md.
 */
import { type Color, colorOrder } from './cards';

export interface CollectionDeck {
  status?: string;
  colorIdentity?: readonly string[];
  tags?: readonly string[];
}

/** Each non-archived deck counts once for each color in its identity. */
export function deckColorCounts(decks: readonly CollectionDeck[]): Record<Color, number> {
  const counts: Record<Color, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  for (const deck of decks) {
    if (deck.status === 'archived') continue;
    for (const color of new Set(deck.colorIdentity ?? [])) {
      if ((colorOrder as readonly string[]).includes(color)) counts[color as Color]++;
    }
  }
  return counts;
}

/** Tag comparison ignores case and treats runs of spaces and underscores as one space. */
export function normalizeTag(tag: string): string {
  return tag.replace(/[_\s]+/g, ' ').trim().toLowerCase();
}

/**
 * The most used deck tags: counted once per non-archived deck, sorted by count
 * and then name, top 12 by default. The label is the first spelling seen.
 */
export function topDeckTags(decks: readonly CollectionDeck[], limit = 12): { label: string; count: number }[] {
  const tags = new Map<string, { label: string; count: number }>();
  for (const deck of decks) {
    if (deck.status === 'archived') continue;
    const seen = new Set<string>();
    for (const tag of deck.tags ?? []) {
      const key = normalizeTag(tag);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const entry = tags.get(key) ?? { label: tag.replace(/[_\s]+/g, ' ').trim(), count: 0 };
      entry.count++;
      tags.set(key, entry);
    }
  }
  return [...tags.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
}

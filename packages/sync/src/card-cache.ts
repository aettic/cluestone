import type { PrintedCard } from '@cluestone/domain';
import { type SqlDatabase, missingPrintingIds, saveCards } from '@cluestone/db';

/**
 * Downloads the card data (names, art, mana costs…) for decks that arrived through sync. The
 * account carries deck lists but never card data, so each device fills its own cache from Scryfall.
 * Printings already tried this run are skipped, so one Scryfall doesn't know isn't asked for again.
 *
 * `onStart` is called when there turns out to be something to download.
 *
 * @returns how many cards were added
 */
export async function fillCardCache(db: SqlDatabase, scryfall: { collection(identifiers: { id: string }[]): Promise<{ cards: PrintedCard[] }> }, tried: Set<string>, onStart?: () => void): Promise<number> {
  const ids = (await missingPrintingIds(db)).filter((id) => !tried.has(id));
  if (ids.length === 0) return 0;
  for (const id of ids) tried.add(id);
  onStart?.();
  try {
    const { cards } = await scryfall.collection(ids.map((id) => ({ id })));
    await saveCards(db, cards);
    return cards.length;
  } catch (error) {
    // Offline or Scryfall busy: try again at the next sync.
    for (const id of ids) tried.delete(id);
    throw error;
  }
}

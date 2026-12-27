import { type SqlDatabase, readSetting, writeSetting } from '@cluestone/db';
import { randomUUID } from 'expo-crypto';

import { notifyDataChanged } from './data-changes';

const pinnedKey = 'pinnedDecks';

/** The decks pinned to the iPad's sidebar, in the order they were pinned. Synced like the other settings. */
export async function readPinnedDecks(db: SqlDatabase): Promise<string[]> {
  const saved = await readSetting<unknown>(db, pinnedKey, []);
  return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
}

/** Pins a deck, or unpins one that is pinned. */
export async function togglePinnedDeck(db: SqlDatabase, deckId: string): Promise<void> {
  const pinned = await readPinnedDecks(db);
  await writeSetting(db, pinnedKey, pinned.includes(deckId) ? pinned.filter((id) => id !== deckId) : [...pinned, deckId], randomUUID);
  notifyDataChanged();
}

import { useRouter } from 'expo-router';

import { useDatabase } from '@/data/database';
import { currentEntryOf } from '@/data/deck-list';

/**
 * Opens a card named in a note: on its deck's page, with its card view open and the list scrolled to
 * it behind. `onLeave` runs just before going there. A card that's no longer in the deck has no place
 * there, so `elsewhere` runs instead, to show it in the version the note is about.
 */
export function useOpenInDeck() {
  const db = useDatabase();
  const router = useRouter();
  return async (deckId: string, oracleId: string, { onLeave, elsewhere }: { onLeave?: () => void; elsewhere: () => void }) => {
    const entry = await currentEntryOf(db, deckId, oracleId).catch(() => undefined);
    if (!entry) return elsewhere();
    onLeave?.();
    router.push(`/decks/${deckId}?card=${entry}&open=1`);
  };
}

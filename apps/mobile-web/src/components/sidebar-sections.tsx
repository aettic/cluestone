import { getCards, listDecks } from '@cluestone/db';
import { usePathname, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useDatabase } from '@/data/database';
import { onDataChanged } from '@/data/data-changes';
import { readPinnedDecks, togglePinnedDeck } from '@/data/pinned-decks';
import { useSelfProfileId } from '@/data/profile';
import { hasTabSidebar, listenToSidebar, setSidebarSections } from '../../modules/tab-sidebar';

/**
 * Fills the iPad's system sidebar under the tabs, like Photos: Pinned (the decks you pinned) and
 * Decks (every deck that isn't archived, by name), each with a thumbnail of its art. A tap
 * opens the deck; press and hold pins or unpins it. Renders nothing itself.
 */
export function SidebarSections() {
  const db = useDatabase();
  const profileId = useSelfProfileId();
  const router = useRouter();
  const pathname = usePathname();
  const path = useRef(pathname);
  useEffect(() => {
    path.current = pathname;
  });

  useEffect(() => {
    if (!hasTabSidebar || !profileId) return;
    let current = true;
    const load = async () => {
      const [all, pinnedIds] = await Promise.all([listDecks(db, profileId), readPinnedDecks(db)]);
      const cards = await getCards(db, all.flatMap((deck) => (deck.cover_printing_id ? [deck.cover_printing_id] : [])));
      if (!current) return;
      const item = (deck: (typeof all)[number]) => ({
        id: deck.id,
        title: deck.name,
        image: cards.get(deck.cover_printing_id ?? '')?.artCrop ?? undefined,
        pinned: pinnedIds.includes(deck.id),
      });
      const pinned = pinnedIds.flatMap((id) => all.find((deck) => deck.id === id) ?? []);
      const decks = all.filter((deck) => deck.status !== 'archived').sort((a, b) => a.name.localeCompare(b.name));
      setSidebarSections([
        { id: 'pinned', title: 'Pinned', items: pinned.map(item) },
        { id: 'decks', title: 'Decks', items: decks.map(item) },
      ]);
    };
    const refresh = () => void load().catch((reason: unknown) => console.warn('Could not load the sidebar', reason));
    refresh();
    const stop = onDataChanged(refresh);
    return () => {
      current = false;
      stop();
    };
    // Moving between pages reads again, so a new, renamed or deleted deck shows up.
  }, [db, profileId, pathname]);

  useEffect(
    () =>
      listenToSidebar({
        onSelect: (id) => {
          const target = `/decks/${id}` as const;
          if (path.current === target) return;
          // From one deck to another swaps the page, so Back still goes to the deck list.
          if (path.current.startsWith('/decks/')) router.replace(target);
          else router.navigate(target);
        },
        onTogglePin: (id) => void togglePinnedDeck(db, id).catch((reason: unknown) => console.warn('Could not pin the deck', reason)),
      }),
    [db, router],
  );
  return null;
}

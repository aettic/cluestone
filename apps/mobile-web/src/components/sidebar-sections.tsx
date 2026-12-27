import { type GameSummary, getCards, listDecks, listGames } from '@cluestone/db';
import { usePathname, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useDatabase } from '@/data/database';
import { onDataChanged } from '@/data/data-changes';
import { formatPlayedDay, loadSeatArt, yourOutcome, yourSeat } from '@/data/games';
import { readPinnedDecks, togglePinnedDeck } from '@/data/pinned-decks';
import { useSelfProfileId } from '@/data/profile';
import { type SidebarButton, hasTabSidebar, listenToSidebar, setSidebarSections } from '../../modules/tab-sidebar';

/** How many games the Recent games section shows. */
const recentGames = 5;

const buttons: SidebarButton[] = [
  { id: 'game', title: 'New game', symbol: 'play.circle' },
  { id: 'deck', title: 'New deck', symbol: 'rectangle.stack.badge.plus' },
];

/** "Loss · Dec 25" */
function describeGame(game: GameSummary): string {
  const outcome = yourOutcome(game);
  const result = outcome === 'win' ? 'Win' : outcome === 'loss' ? 'Loss' : game.status === 'drawn' ? 'Draw' : 'Abandoned';
  return `${result} · ${formatPlayedDay(game.played_on)}`;
}

/**
 * Fills the iPad's system sidebar under the tabs, like Photos, each link with a thumbnail of the
 * deck's art: Pinned (the decks you pinned), Recent games, then Decks and Work in progress by name,
 * folded until opened. Press and hold pins or unpins a deck. New game and New deck stay at the
 * bottom. Renders nothing itself.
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
      const [all, pinnedIds, played] = await Promise.all([listDecks(db, profileId), readPinnedDecks(db), listGames(db, { limit: 20 })]);
      const games = played.filter((game) => yourSeat(game)).slice(0, recentGames);
      const gameArt = await loadSeatArt(db, games);
      const cards = await getCards(db, all.flatMap((deck) => (deck.cover_printing_id ? [deck.cover_printing_id] : [])));
      if (!current) return;
      const item = (deck: (typeof all)[number]) => ({
        id: deck.id,
        title: deck.name,
        image: cards.get(deck.cover_printing_id ?? '')?.artCrop ?? undefined,
        pinned: pinnedIds.includes(deck.id),
      });
      const pinned = pinnedIds.flatMap((id) => all.find((deck) => deck.id === id) ?? []);
      const byName = [...all].sort((a, b) => a.name.localeCompare(b.name));
      setSidebarSections(
        [
          { id: 'pinned', title: 'Pinned', items: pinned.map(item) },
          {
            id: 'games',
            title: 'Recent games',
            items: games.map((game) => {
              const mine = yourSeat(game);
              return {
                id: game.id,
                title: mine?.deck_name ?? 'No deck chosen',
                subtitle: describeGame(game),
                image: gameArt.get(mine?.cover_printing_id ?? ''),
              };
            }),
          },
          { id: 'decks', title: 'Decks', collapsed: true, items: byName.filter((deck) => deck.status !== 'wip' && deck.status !== 'archived').map(item) },
          { id: 'wip', title: 'Work in progress', collapsed: true, items: byName.filter((deck) => deck.status === 'wip').map(item) },
        ],
        buttons,
      );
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
        onSelect: (section, id) => {
          const tab = section === 'games' ? '/games' : '/decks';
          const target = `${tab}/${id}` as const;
          if (path.current === target) return;
          // From one deck or game to another swaps the page, so Back still goes to the list.
          if (path.current.startsWith(`${tab}/`)) router.replace(target);
          else router.navigate(target);
        },
        onButton: (id) => {
          if (id === 'game') router.navigate(`/tracker?new=${Date.now()}`);
          // The form opens on the deck list, so a deck's page gives way to it.
          else if (path.current.startsWith('/decks/')) router.dismissTo('/decks?new=1');
          else router.navigate('/decks?new=1');
        },
        onTogglePin: (id) => void togglePinnedDeck(db, id).catch((reason: unknown) => console.warn('Could not pin the deck', reason)),
      }),
    [db, router],
  );
  return null;
}

import { type GameSummary, type SqlDatabase, getCards, listDecks, listGames } from '@cluestone/db';
import { Platform } from 'react-native';

import { readColorIdentity } from '@/components/color-identity';
import { formatPlayedDate, yourOutcome, yourSeat } from '@/data/games';

/** The App Group the Home Screen widget reads from (also in app.json and targets/widget). */
const appGroup = 'group.com.aettic.cluestone';

/** How many of a deck's latest games the large widget can list. */
const recentCount = 3;

/** One of a deck's latest games. Keep in step with WidgetGame in targets/widget/DeckData.swift. */
export interface WidgetGame {
  id: string;
  result: 'win' | 'loss' | 'draw' | 'abandoned';
  /** Already written out in the device's language, such as "Dec 13, 2026". */
  date: string;
  /** Who else played, such as "Sam, Alex"; empty when nobody is recorded. */
  opponents: string;
}

/** One deck as the widget shows it. Keep in step with WidgetDeck in targets/widget/DeckData.swift. */
export interface WidgetDeck {
  id: string;
  name: string;
  commander: string | null;
  /** Color identity letters in WUBRG order; empty is colorless. */
  colors: string;
  wins: number;
  losses: number;
  art: string | null;
  artist: string | null;
  /** Newest first. */
  recent: WidgetGame[];
}

function widgetGame(game: GameSummary): WidgetGame {
  const outcome = yourOutcome(game);
  const mine = yourSeat(game);
  return {
    id: game.id,
    result: outcome === 'win' || outcome === 'loss' ? outcome : game.status === 'drawn' ? 'draw' : 'abandoned',
    date: formatPlayedDate(game.played_on),
    opponents: game.seats
      .filter((seat) => seat !== mine)
      .map((seat) => seat.player_name)
      .join(', '),
  };
}

/** Your decks as the widget shows them: archived last, otherwise most recently changed first. */
export async function buildWidgetDecks(db: SqlDatabase, profileId: string): Promise<WidgetDeck[]> {
  const decks = await listDecks(db, profileId);
  const cards = await getCards(
    db,
    decks.flatMap((deck) => (deck.cover_printing_id ? [deck.cover_printing_id] : [])),
  );
  // Newest first, so each deck's list fills with its latest games.
  const recent = new Map<string, WidgetGame[]>();
  for (const game of await listGames(db)) {
    const deckId = yourSeat(game)?.deck_id;
    if (!deckId) continue;
    const games = recent.get(deckId) ?? [];
    if (games.length < recentCount) recent.set(deckId, [...games, widgetGame(game)]);
  }
  return decks
    .map((deck) => {
      const cover = deck.cover_printing_id ? cards.get(deck.cover_printing_id) : undefined;
      return {
        archived: deck.status === 'archived',
        deck: {
          id: deck.id,
          name: deck.name,
          commander: deck.commander_names,
          colors: readColorIdentity(deck.color_identity).join(''),
          wins: deck.wins,
          losses: deck.losses,
          art: cover?.artCrop ?? null,
          artist: cover?.artist ?? null,
          recent: recent.get(deck.id) ?? [],
        },
      };
    })
    .sort((a, b) => Number(a.archived) - Number(b.archived))
    .map((row) => row.deck);
}

let lastWritten: string | undefined;

/** Hands the widget the current decks and asks iOS to redraw it. Does nothing off iPhone and iPad, or in a build made before the widget existed. */
export async function syncWidget(db: SqlDatabase, profileId: string): Promise<void> {
  if (Platform.OS !== 'ios') return;
  const json = JSON.stringify({ decks: await buildWidgetDecks(db, profileId) });
  if (json === lastWritten) return;
  try {
    // Loaded here because the module is iOS-only and a build without the widget lacks it.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { ExtensionStorage } = require('@bacons/apple-targets') as typeof import('@bacons/apple-targets');
    new ExtensionStorage(appGroup).set('deckSnapshot', json);
    ExtensionStorage.reloadWidget();
    lastWritten = json;
  } catch {
    // The widget is a nicety: never let it break the app.
  }
}

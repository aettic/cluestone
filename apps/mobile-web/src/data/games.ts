import {
  type DeckSummary,
  type GameSeatDetail,
  type GameSummary,
  type OpponentDeckRow,
  type ProfileRow,
  getCards,
  listDecks,
  listFriends,
  listOpponentDecks,
 SqlDatabase } from '@cluestone/db';
import { type GameOutcome, type GameRecord, seatOutcome, winRate } from '@cluestone/domain';

import { readSelfProfile } from '@/data/database';

/** Everyone who can sit at the table, and their decks: you and your decks, your friends and theirs. */
export interface TableOptions {
  self: ProfileRow;
  friends: ProfileRow[];
  decks: DeckSummary[];
  opponentDecks: OpponentDeckRow[];
  /** Art crops for the decks' tiles, by deck id (yours and your friends'). */
  art: Map<string, string>;
  /** Art crops for players' pictures, by profile id (yours and your friends'). */
  profileArt: Map<string, string>;
}

export async function loadTableOptions(db: SqlDatabase): Promise<TableOptions> {
  const self = await readSelfProfile(db);
  if (!self) throw new Error('Your profile is not ready yet.');
  const [friends, decks, opponentDecks] = await Promise.all([listFriends(db), listDecks(db, self.id), listOpponentDecks(db)]);
  const covers = new Map<string, string>([
    ...decks.flatMap((deck) => (deck.cover_printing_id ? [[deck.id, deck.cover_printing_id] as const] : [])),
    ...opponentDecks.flatMap((deck) => {
      const printing = deck.artwork ?? deck.commander;
      return printing ? [[deck.id, printing] as const] : [];
    }),
  ]);
  const people = [self, ...friends].filter((profile) => profile.art);
  const cards = await getCards(db, [...new Set([...covers.values(), ...people.map((profile) => profile.art!)])]);
  const art = new Map<string, string>();
  for (const [deck, printing] of covers) {
    const crop = cards.get(printing)?.artCrop;
    if (crop) art.set(deck, crop);
  }
  const profileArt = new Map<string, string>();
  for (const profile of people) {
    const crop = cards.get(profile.art!)?.artCrop;
    if (crop) profileArt.set(profile.id, crop);
  }
  return { self, friends, decks, opponentDecks, art, profileArt };
}

/** Art crops for the decks on a list of games' seats, by printing id. */
export async function loadSeatArt(db: SqlDatabase, games: readonly Pick<GameSummary, 'seats'>[]): Promise<Map<string, string>> {
  const ids = [...new Set(games.flatMap((game) => game.seats.flatMap((seat) => (seat.cover_printing_id ? [seat.cover_printing_id] : []))))];
  const cards = await getCards(db, ids);
  const art = new Map<string, string>();
  for (const [id, card] of cards) if (card.artCrop) art.set(id, card.artCrop);
  return art;
}

/** "Sam" or "Seat 2" when nobody is recorded there. */
export function seatName(seats: readonly GameSeatDetail[], seat: number): string {
  return seats.find((entry) => entry.seat === seat)?.player_name ?? `Seat ${seat + 1}`;
}

/** "Sam · Elves", "Sam", or "Seat 2". */
export function seatTitle(detail: GameSeatDetail | undefined, seat: number): string {
  if (!detail) return `Seat ${seat + 1}`;
  return detail.deck_name ? `${detail.player_name} · ${detail.deck_name}` : detail.player_name;
}

/** How a game ended, in a few words. */
export function describeResult(game: Pick<GameSummary, 'status' | 'winner_seat' | 'seats'>): string {
  switch (game.status) {
    case 'completed':
      // An imported loss whose winner wasn't recorded.
      return game.winner_seat === null ? 'Lost · winner not recorded' : `${seatName(game.seats, game.winner_seat)} won`;
    case 'drawn':
      return 'Draw';
    case 'abandoned':
      return 'Abandoned';
    case 'paused':
      return 'Paused';
    default:
      return 'In progress';
  }
}

/** Your seat in a game, if you played. */
export function yourSeat(game: Pick<GameSummary, 'seats'>): GameSeatDetail | undefined {
  return game.seats.find((seat) => seat.player_kind === 'self');
}

/** Your result in a game: win, loss or other (draw, abandoned, or you weren't seated). */
export function yourOutcome(game: Pick<GameSummary, 'status' | 'winner_seat' | 'seats'>): GameOutcome {
  const seat = yourSeat(game);
  return seat ? seatOutcome({ status: game.status, winnerSeat: game.winner_seat }, seat.seat) : 'other';
}

/** "64% of 11 decided games", or a note that there are none yet. Draws don't count (docs/stats.md). */
export function describeWinRate(record: GameRecord): string {
  const rate = winRate(record);
  const decided = record.wins + record.losses;
  if (rate === undefined) return 'No wins or losses yet';
  return `${rate}% win rate over ${decided} decided ${decided === 1 ? 'game' : 'games'}`;
}

/** A calendar date (YYYY-MM-DD) as "Sat, Dec 13, 2026", in the device's language. */
export function formatPlayedOn(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !month || !day) return date;
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

/** A calendar date (YYYY-MM-DD) as "Dec 13", in the device's language, for the tightest spaces. */
export function formatPlayedDay(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !month || !day) return date;
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** A calendar date (YYYY-MM-DD) as "Dec 13, 2026", in the device's language. */
export function formatPlayedDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !month || !day) return date;
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/** "Round 5 · 18 turns", or undefined for a game logged by hand. */
export function describeLength(game: Pick<GameSummary, 'turns' | 'rounds'>): string | undefined {
  if (!game.turns || !game.rounds) return undefined;
  return `Round ${game.rounds} · ${game.turns} ${game.turns === 1 ? 'turn' : 'turns'}`;
}

export const winColor = '#5cc96b';
export const lossColor = '#e5534b';

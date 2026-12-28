import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { PrintedCard } from '@cluestone/domain';

import {
  countPendingGames,
  createDeck,
  createDeckFromShortcut,
  createFriend,
  createOpponentDeck,
  deckGameRecord,
  ensureSelfProfile,
  fillColorIdentities,
  getGame,
  listDecks,
  listFriends,
  listGames,
  listOpponentDecks,
  listPendingGames,
  logGame,
  migrate,
  removeSharedData,
  saveCards,
} from '../src';
import { openTestDatabase } from './node-database';

let db: ReturnType<typeof openTestDatabase>;
let counter = 0;
const ids = { newId: () => `id-${++counter}`, now: () => new Date('2026-12-13T10:00:00Z') };

beforeEach(async () => {
  db = openTestDatabase();
  counter = 0;
  await migrate(db);
});
afterEach(() => db.close());

const signIn = (account: string) => db.runAsync("INSERT INTO sync_state (key, value) VALUES ('sync_user', ?)", [account]);

/** What Olivia's device holds after she accepts Taylor's invite and his games come down. */
async function oliviaDevice() {
  await signIn('olivia');
  await db.runAsync("INSERT INTO profile (id, owner_id, account_id, kind, display_name, created_at, updated_at) VALUES ('me', 'olivia', 'olivia', 'self', 'Olivia', 'x', 'x')", []);
  // Taylor's friend entry for her, and his shortcut for her deck.
  await db.runAsync("INSERT INTO profile (id, owner_id, kind, display_name, linked_account_id, created_at, updated_at) VALUES ('t-olivia', 'taylor', 'guest', 'Liv', 'olivia', 'x', 'x')", []);
  await db.runAsync("INSERT INTO profile (id, owner_id, account_id, kind, display_name, created_at, updated_at) VALUES ('t-self', 'taylor', 'taylor', 'guest', 'Taylor', 'x', 'x')", []);
  await db.runAsync("INSERT INTO opponent_deck (id, guest_profile_id, name, commander, created_at, updated_at) VALUES ('shortcut', 't-olivia', 'Liv: Krenko', 'krenko', 'x', 'x')", []);
  // Her friend entry for Taylor (hers), with his deck as a shortcut.
  await db.runAsync("INSERT INTO profile (id, owner_id, kind, display_name, linked_account_id, created_at, updated_at) VALUES ('friend-taylor', 'olivia', 'guest', 'Taylor', 'taylor', 'x', 'x')", []);
  const game = (id: string, winner: number) =>
    db.runAsync(
      `INSERT INTO game (id, played_on, status, winner_seat, seat_count, ended_at, created_at, updated_at)
       VALUES (?, '2026-12-13', 'completed', ?, 2, '2026-12-13T10:00:00Z', 'x', 'x')`,
      [id, winner],
    );
  await game('g1', 1);
  await game('g2', 0);
  for (const g of ['g1', 'g2']) {
    await db.runAsync("INSERT INTO game_seat (id, game_id, seat, profile_id, color) VALUES (?, ?, 0, 't-self', 'red')", [`${g}-0`, g]);
    await db.runAsync("INSERT INTO game_seat (id, game_id, seat, profile_id, opponent_deck_id, color) VALUES (?, ?, 1, 't-olivia', 'shortcut', 'blue')", [`${g}-1`, g]);
    await db.runAsync("INSERT INTO game_member (id, game_id, user_id, status) VALUES (?, ?, 'olivia', 'pending')", [`m-${g}`, g]);
  }
}

describe('games someone else recorded', () => {
  it('stay out of the history until approved, and wait in the review list', async () => {
    await oliviaDevice();
    expect(await listGames(db)).toHaveLength(0);
    expect((await listPendingGames(db)).map((game) => game.id).sort()).toEqual(['g1', 'g2']);
    expect(await countPendingGames(db)).toBe(2);

    await db.runAsync("UPDATE game_member SET status = 'approved' WHERE game_id = 'g1'", []);
    expect((await listGames(db)).map((game) => game.id)).toEqual(['g1']);
    expect(await countPendingGames(db)).toBe(1);
  });

  it('show the friend entry that stands for you as you', async () => {
    await oliviaDevice();
    const game = await getGame(db, 'g1');
    expect(game?.seats.find((seat) => seat.player_name === 'Liv')?.player_kind).toBe('self');
    expect(game?.seats.find((seat) => seat.player_name === 'Taylor')?.player_kind).toBe('guest');
  });

  it('count for the deck you matched the shortcut to, once approved', async () => {
    await oliviaDevice();
    const profile = (await ensureSelfProfile(db, ids.newId)).id;
    const deck = await createDeck(db, profile, 'Krenko, my way', ids);
    await db.runAsync("UPDATE opponent_deck SET linked_deck_id = ? WHERE id = 'shortcut'", [deck.id]);
    expect((await deckGameRecord(db, deck.id)).record.played).toBe(0);

    await db.runAsync("UPDATE game_member SET status = 'approved'", []);
    const record = await deckGameRecord(db, deck.id);
    expect(record.record.played).toBe(2);
    expect(record.record.wins).toBe(1);
    expect(record.revisions).toEqual([]);
    expect((await listDecks(db, profile))[0]).toMatchObject({ wins: 1, losses: 1, games: 2 });
    expect(await listGames(db, { deckId: deck.id })).toHaveLength(2);
    const seat = (await getGame(db, 'g1'))!.seats.find((candidate) => candidate.player_name === 'Liv')!;
    expect(seat).toMatchObject({ deck_id: deck.id, deck_name: 'Krenko, my way' });
  });
});

describe("another account's friends", () => {
  it('stay out of your friends and decks lists', async () => {
    await oliviaDevice();
    expect((await listFriends(db)).map((friend) => friend.display_name)).toEqual(['Taylor']);
    expect(await listOpponentDecks(db)).toEqual([]);
  });

  it('make a deck of your own from a shortcut', async () => {
    await oliviaDevice();
    const profile = (await ensureSelfProfile(db, ids.newId)).id;
    await db.runAsync("UPDATE opponent_deck SET artwork = 'art', bracket_level = 3, partner_commander = 'tymna' WHERE id = 'shortcut'", []);
    const deckId = await createDeckFromShortcut(db, 'shortcut', profile, ids);
    expect(await db.getFirstAsync('SELECT name, artwork, bracket_level FROM deck WHERE id = ?', [deckId])).toEqual({ name: 'Liv: Krenko', artwork: 'art', bracket_level: 3 });
    const commanders = await db.getAllAsync<{ printing_id: string }>('SELECT printing_id FROM deck_entry WHERE commander = 1 ORDER BY id', []);
    expect(commanders.map((row) => row.printing_id).sort()).toEqual(['krenko', 'tymna']);
  });

  it("give the new deck its commander's colors, as soon as the card data is here", async () => {
    await oliviaDevice();
    const profile = (await ensureSelfProfile(db, ids.newId)).id;
    const colors = (id: string) => db.getFirstAsync('SELECT color_identity FROM deck WHERE id = ?', [id]);
    const krenko: PrintedCard = {
      id: 'krenko', oracleId: 'o-krenko', name: 'Krenko', colors: ['R'], colorIdentity: ['R'], commanderLegality: 'legal', gameChanger: false,
      set: 'abc', setName: 'Set', collectorNumber: '1', language: 'en', finishes: ['nonfoil'], promoTypes: [], images: [],
    };
    const early = await createDeckFromShortcut(db, 'shortcut', profile, ids);
    expect(await colors(early)).toEqual({ color_identity: null });
    await saveCards(db, [krenko]);
    expect(await fillColorIdentities(db)).toBe(1);
    expect(await colors(early)).toEqual({ color_identity: '["R"]' });
    const later = await createDeckFromShortcut(db, 'shortcut', profile, ids);
    expect(await colors(later)).toEqual({ color_identity: '["R"]' });
  });
});

describe('signing out', () => {
  it("removes other people's games, friends and decks, and keeps your own", async () => {
    await oliviaDevice();
    await db.runAsync("INSERT INTO game_member (id, game_id, user_id, status) VALUES ('m-own', 'own', 'olivia', 'approved')", []);
    const friend = await createFriend(db, 'Sam', ids);
    const deck = await createOpponentDeck(db, friend.id, { name: 'Sam: Atraxa', commander: null, bracketLevel: null }, ids);
    await logGame(db, { playedOn: '2026-12-14', seatCount: 2, ending: { kind: 'win', seat: 0 }, seats: [{ profileId: 'me' }, { profileId: friend.id, opponentDeckId: deck }] }, ids);

    await removeSharedData(db);

    expect(await db.getAllAsync('SELECT id FROM game WHERE id IN (?, ?)', ['g1', 'g2'])).toEqual([]);
    expect((await db.getAllAsync('SELECT id FROM game', [])).length).toBe(1);
    expect(await db.getAllAsync('SELECT id FROM profile WHERE owner_id = ?', ['taylor'])).toEqual([]);
    expect(await db.getAllAsync('SELECT id FROM opponent_deck WHERE id = ?', ['shortcut'])).toEqual([]);
    expect(await db.getFirstAsync('SELECT id FROM opponent_deck WHERE id = ?', [deck])).not.toBeNull();
    expect(await db.getFirstAsync("SELECT id FROM profile WHERE id = 'friend-taylor'", [])).not.toBeNull();
    expect(await db.getAllAsync('SELECT id FROM game_member', [])).toEqual([]);
  });
});

describe('seats from other accounts', () => {
  it("may name a deck revision this device doesn't have", async () => {
    await signIn('olivia');
    await db.runAsync("INSERT INTO profile (id, owner_id, kind, display_name, created_at, updated_at) VALUES ('p', 'taylor', 'guest', 'Taylor', 'x', 'x')", []);
    await db.runAsync("INSERT INTO game (id, played_on, status, seat_count, created_at, updated_at) VALUES ('g', '2026-12-13', 'completed', 2, 'x', 'x')", []);
    await db.runAsync("INSERT INTO game_seat (id, game_id, seat, profile_id, deck_revision_id, color) VALUES ('s', 'g', 0, 'p', 'taylors-revision', 'red')", []);
    expect(await db.getFirstAsync('SELECT id FROM game_seat WHERE id = ?', ['s'])).toEqual({ id: 's' });
  });
});

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  createFriend,
  createOpponentDeck,
  deleteFriend,
  deleteOpponentDeck,
  friendUsage,
  ensureSelfProfile,
  listFriends,
  listOpponentDecks,
  migrate,
  renameProfile,
  setProfileLook,
  updateOpponentDeck,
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

describe('players', () => {
  it('sets a friend’s picture and color, and clears them', async () => {
    const friend = await createFriend(db, 'Sam', ids);
    expect(friend.art).toBeNull();
    await setProfileLook(db, friend.id, { art: 'printing-1', color: '#336699' }, ids.now);
    expect(await listFriends(db)).toMatchObject([{ art: 'printing-1', color: '#336699' }]);
    await setProfileLook(db, friend.id, { art: null, color: 'red' }, ids.now);
    expect(await listFriends(db)).toMatchObject([{ art: null, color: 'red' }]);
    await expect(setProfileLook(db, friend.id, { art: null, color: 'pink' }, ids.now)).rejects.toThrow('color');
  });

  it('renames your profile', async () => {
    const self = await ensureSelfProfile(db, ids.newId);
    await renameProfile(db, self.id, '  Taylor  ');
    expect((await ensureSelfProfile(db, ids.newId)).display_name).toBe('Taylor');
    await expect(renameProfile(db, self.id, ' ')).rejects.toThrow('needs a name');
  });

  it('keeps friends and their decks, and deletes both together', async () => {
    await ensureSelfProfile(db, ids.newId);
    const sam = await createFriend(db, 'Sam', ids);
    await createFriend(db, 'alex', ids);
    expect((await listFriends(db)).map((friend) => friend.display_name)).toEqual(['alex', 'Sam']);

    const deckId = await createOpponentDeck(db, sam.id, { name: 'Elves', commander: 'printing-1', bracketLevel: 3 }, ids);
    await updateOpponentDeck(db, deckId, { name: 'Elfball', commander: 'printing-1', bracketLevel: 4, artwork: 'printing-2' });
    expect(await listOpponentDecks(db)).toMatchObject([{ name: 'Elfball', guest_profile_id: sam.id, bracket_level: 4, artwork: 'printing-2' }]);
    // Left out, the artwork stays; null goes back to the commander's.
    await updateOpponentDeck(db, deckId, { name: 'Elfball', commander: 'printing-1', bracketLevel: 4 });
    expect(await listOpponentDecks(db)).toMatchObject([{ artwork: 'printing-2' }]);
    await updateOpponentDeck(db, deckId, { name: 'Elfball', commander: 'printing-1', bracketLevel: 4, artwork: null });
    expect(await listOpponentDecks(db)).toMatchObject([{ artwork: null }]);

    // A partner commander is kept, and left alone when the field is left out.
    await updateOpponentDeck(db, deckId, { name: 'Elfball', commander: 'printing-1', partnerCommander: 'printing-3', bracketLevel: 4 });
    await updateOpponentDeck(db, deckId, { name: 'Elfball', commander: 'printing-1', bracketLevel: 4 });
    expect(await listOpponentDecks(db)).toMatchObject([{ partner_commander: 'printing-3' }]);
    await updateOpponentDeck(db, deckId, { name: 'Elfball', commander: 'printing-1', partnerCommander: null, bracketLevel: 4 });
    expect(await listOpponentDecks(db)).toMatchObject([{ partner_commander: null }]);

    await createOpponentDeck(db, sam.id, { name: 'Dragons', commander: null, bracketLevel: null }, ids);
    await deleteOpponentDeck(db, deckId);
    expect((await listOpponentDecks(db)).map((deck) => deck.name)).toEqual(['Dragons']);

    await deleteFriend(db, sam.id);
    expect((await listFriends(db)).map((friend) => friend.display_name)).toEqual(['alex']);
    expect(await listOpponentDecks(db)).toEqual([]);
  });

  it('hides a friend who played in saved games instead of deleting them', async () => {
    const self = await ensureSelfProfile(db, ids.newId);
    const sam = await createFriend(db, 'Sam', ids);
    const deckId = await createOpponentDeck(db, sam.id, { name: 'Elves', commander: null, bracketLevel: null }, ids);
    await db.runAsync("INSERT INTO game (id, played_on, created_at, updated_at) VALUES ('g1', '2026-12-13', 'x', 'x')", []);
    await db.runAsync("INSERT INTO game_seat (id, game_id, seat, profile_id, color) VALUES ('s1', 'g1', 0, ?, 'red')", [self.id]);
    await db.runAsync("INSERT INTO game_seat (id, game_id, seat, profile_id, opponent_deck_id, color) VALUES ('s2', 'g1', 1, ?, ?, 'blue')", [sam.id, deckId]);
    expect(await friendUsage(db, sam.id)).toEqual({ games: 1, decks: 1 });

    await deleteFriend(db, sam.id);
    expect(await listFriends(db)).toEqual([]);
    expect(await listOpponentDecks(db)).toEqual([]);
    // The game keeps the friend's name through their (hidden) profile and loses only the deck link.
    expect(await db.getFirstAsync('SELECT p.display_name, s.opponent_deck_id FROM game_seat s JOIN profile p ON p.id = s.profile_id WHERE s.id = ?', ['s2'])).toMatchObject({
      display_name: 'Sam',
      opponent_deck_id: null,
    });
  });
});

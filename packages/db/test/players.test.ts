import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  createFriend,
  createOpponentDeck,
  deleteFriend,
  deleteOpponentDeck,
  ensureSelfProfile,
  listFriends,
  listOpponentDecks,
  migrate,
  renameProfile,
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
});

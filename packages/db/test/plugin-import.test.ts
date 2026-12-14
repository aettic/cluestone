import { readPluginGames } from '@cluestone/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  createDeck,
  createFriend,
  deckGameRecord,
  editDeckList,
  ensureSelfProfile,
  getGame,
  importPluginGames,
  listDecks,
  listFriends,
  listGames,
  listOpponentDecks,
  migrate,
} from '../src';
import { openTestDatabase } from './node-database';

let db: ReturnType<typeof openTestDatabase>;
let counter = 0;
const ids = { newId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`, now: () => new Date('2026-12-13T10:00:00Z') };
let me: string;

beforeEach(async () => {
  db = openTestDatabase();
  counter = 0;
  await migrate(db);
  me = (await ensureSelfProfile(db, ids.newId)).id;
});
afterEach(() => db.close());

const tracked = {
  version: 1,
  date: '2026-12-11',
  result: 'Loss',
  ownSeat: 2,
  outcome: 0,
  seats: [
    { player: 'Mike', deck: 'Mothman' },
    { player: 'Olivia', deck: "Jace's Hopes and Fears" },
    { player: 'Taylor', deck: 'The Fool’s Journey' },
  ],
  startingPlayer: 0,
  player: 1,
  round: 1,
  turn: 2,
  life: [35, 0, 12],
  damage: [
    [0, 0, 0],
    [0, 0, 0],
    [9, 0, 0],
  ],
  colors: ['red', 'blue', 'green'],
  history: { 1: { round: 1, player: 0, life: [40, 40, 40] }, 2: { round: 1, player: 1, life: [38, 10, 30] } },
};

const files = [
  {
    path: "Cluestone/Deck/The Fool's Journey/Games/2026-12-11.md",
    text: `---\ndate: 2026-12-11\ndeck: The Fool's Journey\nresult: Loss\ntracker_game_id: aaaaaaaa-0000-4000-8000-000000000001\n---\n\n## How did it go?\nMothman won.\n`,
  },
  {
    path: "Cluestone/Deck/The Fool's Journey/Games/History/aaaaaaaa-0000-4000-8000-000000000001.md",
    text: '```json\n' + JSON.stringify(tracked) + '\n```',
  },
  {
    path: 'Cluestone/Deck/Moth-Eaten/Games/2026-11-06.md',
    text: '---\ndate: 2026-11-07\ndeck: Moth-Eaten\nopponents:\n  - Mike\n  - Cody\nresult: Loss\n---\n# How did it go?\nNot bad.\n',
  },
  {
    path: 'Cluestone/Deck/Old Deck/Games/2026-10-01.md',
    text: '---\ndate: 2026-10-01\ndeck: Old Deck\nopponents:\n  - Amy\nresult: Win\n---\n',
  },
];

describe('importing the plugin’s games', () => {
  it('links your decks by name, adds friends and their decks, and keeps replay and notes', async () => {
    const fool = await createDeck(db, me, "The Fool's Journey", ids);
    const moth = await createDeck(db, me, 'Moth-Eaten', ids);
    await editDeckList(db, moth.id, [{ kind: 'add', printingId: 'p1' }], ids);
    await createFriend(db, 'mike', ids);

    const { games } = readPluginGames(files);
    const report = await importPluginGames(db, games, ids);
    expect(report).toMatchObject({ imported: 3, skipped: 0, missingDecks: ['Old Deck'] });
    expect(report.addedFriends.sort()).toEqual(['Amy', 'Cody', 'Olivia']);
    expect(report.addedOpponentDecks.sort()).toEqual(["Mike: Mothman", "Olivia: Jace's Hopes and Fears"]);
    expect((await listFriends(db)).map((friend) => friend.display_name)).toEqual(['Amy', 'Cody', 'mike', 'Olivia']);
    expect((await listOpponentDecks(db)).length).toBe(2);

    const tracker = await getGame(db, 'aaaaaaaa-0000-4000-8000-000000000001');
    expect(tracker).toMatchObject({ played_on: '2026-12-11', status: 'completed', winner_seat: 0, seat_count: 3, turns: 2 });
    expect(tracker?.snapshots.length).toBe(2);
    expect(tracker?.final?.life).toEqual([35, 0, 12]);
    expect(tracker?.seats.map((seat) => [seat.player_name, seat.deck_name, seat.journal])).toEqual([
      ['mike', 'Mothman', null],
      ['Olivia', "Jace's Hopes and Fears", null],
      ['You', "The Fool's Journey", 'How did it go?\nMothman won.'],
    ]);

    // The hand-written loss has no winner: it's a loss for your deck, at its first revision.
    expect((await deckGameRecord(db, moth.id)).revisions).toEqual([expect.objectContaining({ number: 1, record: { played: 1, wins: 0, losses: 1, other: 0 } })]);
    expect((await deckGameRecord(db, fool.id)).record).toEqual({ played: 1, wins: 0, losses: 1, other: 0 });
    const summaries = await listDecks(db, me);
    expect(summaries.find((deck) => deck.id === moth.id)).toMatchObject({ wins: 0, losses: 1, games: 1 });
    // The next change to the list starts revision 2, so the old games keep pointing at revision 1.
    expect((await editDeckList(db, moth.id, [{ kind: 'add', printingId: 'p2' }], ids)).number).toBe(2);
  });

  it('skips games already imported', async () => {
    const { games } = readPluginGames(files);
    await importPluginGames(db, games, ids);
    const again = await importPluginGames(db, games, ids);
    expect(again).toMatchObject({ imported: 0, skipped: 3, addedFriends: [] });
    expect((await listGames(db)).length).toBe(3);
  });
});

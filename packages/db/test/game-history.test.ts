import { advanceTurn, changeLife, endGame, newGame, setPartner } from '@cluestone/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  copyGameSeats,
  createDeck,
  createFriend,
  createOpponentDeck,
  currentRevision,
  deckGameRecord,
  deleteGame,
  discardUnfinishedGame,
  editDeckList,
  ensureSelfProfile,
  getGame,
  listDecks,
  listGameSeats,
  listGames,
  logGame,
  migrate,
  saveTrackerGame,
  setGameSeat,
  setSeatJournal,
  updateGame,
} from '../src';
import { openTestDatabase } from './node-database';

let db: ReturnType<typeof openTestDatabase>;
let counter = 0;
const ids = { newId: () => `id-${++counter}`, now: () => new Date('2026-12-13T10:00:00Z') };
let me: string;
let friend: string;

beforeEach(async () => {
  db = openTestDatabase();
  counter = 0;
  await migrate(db);
  me = (await ensureSelfProfile(db, ids.newId)).id;
  friend = (await createFriend(db, 'Sam', ids)).id;
});
afterEach(() => db.close());

describe('seats', () => {
  it('links your deck to its current revision and keeps it there', async () => {
    const deck = await createDeck(db, me, 'Moth', ids);
    const first = await currentRevision(db, deck.id);
    const game = newGame({ seatCount: 2, startingSeat: 0 });
    await saveTrackerGame(db, 'g1', game, ids.newId);
    await setGameSeat(db, 'g1', 0, { profileId: me, deckId: deck.id }, ids.newId);

    // The list changes during the game: that goes into a new revision.
    const second = await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'p1' }], ids);
    expect(second.number).toBe(2);
    // Choosing the same deck again keeps the revision that was played.
    await setGameSeat(db, 'g1', 0, { profileId: me, deckId: deck.id }, ids.newId);
    const [seat] = await listGameSeats(db, 'g1');
    expect(seat?.deck_revision_id).toBe(first?.id);
    expect(seat?.deck_name).toBe('Moth');
    expect(seat?.player_name).toBe('You');
  });

  it('never gives two seats of a game the same color', async () => {
    await saveTrackerGame(db, 'g1', newGame({ seatCount: 3 }), ids.newId);
    await setGameSeat(db, 'g1', 0, { profileId: me }, ids.newId, { color: 'blue' });
    await setGameSeat(db, 'g1', 1, { profileId: friend }, ids.newId, { color: 'blue' });
    await setGameSeat(db, 'g1', 2, { profileId: friend }, ids.newId);
    const colors = (await listGameSeats(db, 'g1')).map((seat) => seat.color);
    expect(new Set(colors).size).toBe(3);
    expect(colors[0]).toBe('blue');
  });

  it('keeps the journal when the player changes and clears a seat', async () => {
    await saveTrackerGame(db, 'g1', newGame({ seatCount: 3 }), ids.newId);
    const opponent = await createOpponentDeck(db, friend, { name: 'Elves', commander: null, bracketLevel: null }, ids);
    await setGameSeat(db, 'g1', 1, { profileId: friend, opponentDeckId: opponent }, ids.newId);
    await setSeatJournal(db, 'g1', 1, '  Fun game  ');
    await setGameSeat(db, 'g1', 1, { profileId: friend }, ids.newId);
    let seats = await listGameSeats(db, 'g1');
    expect(seats).toMatchObject([{ seat: 1, journal: 'Fun game', deck_name: null, opponent_deck_id: null }]);
    await setGameSeat(db, 'g1', 1, null, ids.newId);
    seats = await listGameSeats(db, 'g1');
    expect(seats).toEqual([]);
  });

  it('follows the Partner toggle, and goes away with a discarded game', async () => {
    let game = newGame({ seatCount: 2 });
    await saveTrackerGame(db, 'g1', game, ids.newId);
    await setGameSeat(db, 'g1', 1, { profileId: friend }, ids.newId);
    game = setPartner(game, 1, true);
    await saveTrackerGame(db, 'g1', game, ids.newId);
    expect((await listGameSeats(db, 'g1'))[0]?.partner).toBe(1);
    await discardUnfinishedGame(db, 'g1');
    expect(await listGameSeats(db, 'g1')).toEqual([]);
  });

  it('copies the table to the next game', async () => {
    const deck = await createDeck(db, me, 'Moth', ids);
    await saveTrackerGame(db, 'g1', newGame({ seatCount: 4 }), ids.newId);
    await setGameSeat(db, 'g1', 0, { profileId: me, deckId: deck.id }, ids.newId);
    await setGameSeat(db, 'g1', 3, { profileId: friend }, ids.newId);
    await saveTrackerGame(db, 'g2', newGame({ seatCount: 3 }), ids.newId);
    await copyGameSeats(db, 'g1', 'g2', 3, ids.newId);
    expect((await listGameSeats(db, 'g2')).map((seat) => [seat.seat, seat.player_name, seat.deck_name])).toEqual([[0, 'You', 'Moth']]);
  });
});

describe('history', () => {
  it('lists ended games with their seats, turns and rounds, newest first', async () => {
    let game = newGame({ seatCount: 2, startingSeat: 0 });
    game = advanceTurn(changeLife(advanceTurn(game), 1, -40));
    game = endGame(game, { kind: 'win', seat: 0 });
    await saveTrackerGame(db, 'tracked', game, ids.newId, new Date(2026, 11, 12, 20));
    await setGameSeat(db, 'tracked', 0, { profileId: me }, ids.newId);
    await saveTrackerGame(db, 'unfinished', newGame({ seatCount: 2 }), ids.newId);
    const logged = await logGame(
      db,
      { playedOn: '2026-12-13', seatCount: 4, ending: { kind: 'draw' }, seats: [null, { profileId: friend }], journals: { 1: 'Long one' } },
      ids,
    );

    const games = await listGames(db);
    expect(games.map((entry) => entry.id)).toEqual([logged, 'tracked']);
    expect(games[0]).toMatchObject({ status: 'drawn', seat_count: 4, turns: null, seats: [{ seat: 1, player_name: 'Sam', journal: 'Long one' }] });
    expect(games[1]).toMatchObject({ status: 'completed', winner_seat: 0, seat_count: 2, turns: 3, rounds: 2, played_on: '2026-12-12' });
  });

  it('gives a tracked game its snapshots and final values for replay', async () => {
    let game = newGame({ seatCount: 2, startingSeat: 0 });
    game = advanceTurn(changeLife(game, 1, -3));
    game = endGame(changeLife(game, 0, -5), { kind: 'win', seat: 1 });
    await saveTrackerGame(db, 'g1', game, ids.newId);
    const detail = await getGame(db, 'g1');
    expect(detail?.snapshots.map((snapshot) => snapshot.life)).toEqual([
      [40, 40],
      [40, 37],
    ]);
    expect(detail?.final?.life).toEqual([35, 37]);
    expect(detail?.final).toMatchObject({ turn: 2, round: game.round, activeSeat: game.activeSeat });
    expect(detail?.colors).toEqual(game.colors);
  });

  it('keeps the final values on a device that has no live_state', async () => {
    let game = newGame({ seatCount: 2, startingSeat: 0 });
    game = advanceTurn(changeLife(game, 1, -3));
    game = endGame(changeLife(game, 0, -5), { kind: 'win', seat: 1 });
    await saveTrackerGame(db, 'g2', game, ids.newId);
    await db.runAsync('UPDATE game SET live_state = NULL WHERE id = ?', ['g2']);
    const detail = await getGame(db, 'g2');
    expect(detail?.snapshots.map((snapshot) => snapshot.life)).toEqual([
      [40, 40],
      [40, 37],
    ]);
    expect(detail?.final).toMatchObject({ turn: 2, life: [35, 37], activeSeat: game.activeSeat });
  });

  it('corrects a result and deletes a game', async () => {
    const id = await logGame(db, { playedOn: '2026-12-01', seatCount: 2, ending: { kind: 'win', seat: 0 }, seats: [{ profileId: me }] }, ids);
    await updateGame(db, id, { ending: { kind: 'draw' }, playedOn: '2026-12-02' });
    expect(await getGame(db, id)).toMatchObject({ status: 'drawn', winner_seat: null, played_on: '2026-12-02' });
    await expect(updateGame(db, id, { playedOn: 'yesterday' })).rejects.toThrow();
    await deleteGame(db, id);
    expect(await getGame(db, id)).toBeNull();
  });

  it('rejects a winner who is not at the table', async () => {
    await expect(logGame(db, { playedOn: '2026-12-01', seatCount: 2, ending: { kind: 'win', seat: 3 }, seats: [] }, ids)).rejects.toThrow();
  });
});

describe('deck records', () => {
  it('counts your games with a deck, overall and by revision', async () => {
    const deck = await createDeck(db, me, 'Moth', ids);
    const play = (ending: Parameters<typeof logGame>[1]['ending'], seat = 0) =>
      logGame(db, { playedOn: '2026-12-01', seatCount: 4, ending, seats: [{ profileId: me, deckId: deck.id }] }, ids).then(() => seat);
    await play({ kind: 'win', seat: 0 });
    await play({ kind: 'win', seat: 2 });
    await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'p1' }], ids);
    await play({ kind: 'win', seat: 0 });
    await play({ kind: 'draw' });
    await play({ kind: 'abandon' });

    const { record, revisions } = await deckGameRecord(db, deck.id);
    expect(record).toEqual({ played: 4, wins: 2, losses: 1, other: 1 });
    expect(revisions.map((revision) => [revision.number, revision.record.wins, revision.record.losses])).toEqual([
      [1, 1, 1],
      [2, 1, 0],
    ]);
    const [summary] = await listDecks(db, me);
    expect(summary).toMatchObject({ wins: 2, losses: 1, games: 4 });
    expect((await listGames(db, { deckId: deck.id })).length).toBe(5);
  });

  it("doesn't count a friend playing a borrowed deck as your record", async () => {
    const deck = await createDeck(db, me, 'Moth', ids);
    await logGame(db, { playedOn: '2026-12-01', seatCount: 2, ending: { kind: 'win', seat: 1 }, seats: [null, { profileId: friend, deckId: deck.id }] }, ids);
    expect((await deckGameRecord(db, deck.id)).record.played).toBe(0);
  });
});

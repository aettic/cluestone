import { advanceTurn, changeCommanderDamage, changeLife, endGame, newGame, pauseGame, rewindTo, setPartner } from '@cluestone/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { discardUnfinishedGame, loadUnfinishedGame, migrate, saveTrackerGame } from '../src';
import { openTestDatabase } from './node-database';

let db: ReturnType<typeof openTestDatabase>;
let ids = 0;
const newId = () => `id-${++ids}`;

beforeEach(async () => {
  db = openTestDatabase();
  ids = 0;
  await migrate(db);
});
afterEach(() => db.close());

describe('saving the tracker game', () => {
  it('picks a game up exactly where it was left', async () => {
    let game = newGame({ seatCount: 4, startingSeat: 0 });
    game = setPartner(game, 2, true);
    game = changeLife(game, 1, -5);
    game = advanceTurn(game);
    game = changeCommanderDamage(game, 0, 2, 1, 7);
    game = advanceTurn(game);
    game = changeLife(game, 3, 2);
    await saveTrackerGame(db, 'g1', game, newId);

    const loaded = await loadUnfinishedGame(db);
    expect(loaded?.id).toBe('g1');
    expect(loaded?.game).toEqual(game);
  });

  it('forgets turns after a rewind', async () => {
    let game = newGame({ seatCount: 3, startingSeat: 0 });
    game = advanceTurn(advanceTurn(advanceTurn(game)));
    await saveTrackerGame(db, 'g1', game, newId);
    game = rewindTo(game, 2);
    await saveTrackerGame(db, 'g1', game, newId);

    const loaded = await loadUnfinishedGame(db);
    expect(Object.keys(loaded!.game.history)).toEqual(['1', '2']);
    expect(loaded?.game).toEqual(game);
  });

  it('keeps a paused game and leaves ended games alone', async () => {
    await saveTrackerGame(db, 'paused', pauseGame(newGame({ seatCount: 2 })), newId, new Date('2026-12-13T10:00:00Z'));
    await saveTrackerGame(db, 'ended', endGame(newGame({ seatCount: 2 }), { kind: 'win', seat: 1 }), newId, new Date('2026-12-13T11:00:00Z'));

    const loaded = await loadUnfinishedGame(db);
    expect(loaded?.id).toBe('paused');
    expect(loaded?.game.status).toBe('paused');
    const ended = await db.getFirstAsync<{ status: string; winner_seat: number; ended_at: string }>(
      "SELECT status, winner_seat, ended_at FROM game WHERE id = 'ended'",
      [],
    );
    expect(ended).toEqual({ status: 'completed', winner_seat: 1, ended_at: '2026-12-13T11:00:00.000Z' });
  });

  it('discards an unfinished game but never an ended one', async () => {
    await saveTrackerGame(db, 'open', newGame(), newId);
    await saveTrackerGame(db, 'done', endGame(newGame(), { kind: 'draw' }), newId);
    await discardUnfinishedGame(db, 'open');
    await discardUnfinishedGame(db, 'done');

    expect(await loadUnfinishedGame(db)).toBeNull();
    expect(await db.getAllAsync('SELECT id FROM game', [])).toEqual([{ id: 'done' }]);
    expect(await db.getAllAsync("SELECT id FROM game_snapshot WHERE game_id = 'open'", [])).toEqual([]);
  });

  it('ignores a saved state it cannot read', async () => {
    await saveTrackerGame(db, 'g1', newGame(), newId);
    await db.runAsync("UPDATE game SET live_state = '{broken'", []);
    expect(await loadUnfinishedGame(db)).toBeNull();
  });
});

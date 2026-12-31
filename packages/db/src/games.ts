import {
  type GameStatus,
  type SeatColor,
  type SeatCount,
  type TrackerGame,
  type TurnSnapshot,
  defaultSeatColors,
  isSeatColor,
  seatCounts,
} from '@cluestone/domain';

import type { SqlDatabase } from './migrate';
import { type GameRow, type GameSnapshotRow, endSnapshotToRow, snapshotFromRow, snapshotToRow } from './rows';

/**
 * Saving the tracker's game on the device, so closing or reloading the app
 * doesn't lose it.
 *
 * - The `game` row holds the settings and status, and `live_state` holds the
 *   values of the turn being played (life, commander damage, active seat …).
 * - `game_snapshot` holds one row per turn boundary, for Previous Turn and Rewind.
 * - A seat gets a `game_seat` row once a player is chosen for it (game-history.ts);
 *   each seat's color and Partner toggle also live in `live_state`.
 */

/** What `live_state` holds: the game as it stands, without the per-turn history. */
interface LiveState extends TurnSnapshot {
  seatCount: SeatCount;
  colors: SeatColor[];
  partner: boolean[];
  turnTracking?: boolean;
}

const unfinished: readonly GameStatus[] = ['in_progress', 'paused'];

/** The local calendar date, YYYY-MM-DD. */
export function localDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function liveState(game: TrackerGame): LiveState {
  return {
    seatCount: game.seatCount,
    colors: game.colors,
    partner: game.partner,
    turnTracking: game.turnTracking,
    turn: game.turn,
    round: game.round,
    activeSeat: game.activeSeat,
    life: game.life,
    commanderDamage: game.commanderDamage,
  };
}

function isLiveState(value: unknown): value is LiveState {
  if (typeof value !== 'object' || value === null) return false;
  const state = value as Partial<LiveState>;
  const count = state.seatCount;
  return (
    seatCounts.includes(count as SeatCount) &&
    Array.isArray(state.life) &&
    state.life.length === count &&
    Array.isArray(state.commanderDamage) &&
    state.commanderDamage.length === count &&
    (state.turnTracking === undefined || typeof state.turnTracking === 'boolean') &&
    Array.isArray(state.partner) &&
    Array.isArray(state.colors) &&
    state.colors.every(isSeatColor) &&
    Number.isSafeInteger(state.turn) &&
    Number.isSafeInteger(state.round) &&
    Number.isSafeInteger(state.activeSeat)
  );
}

/**
 * Saves the game: creates its row the first time, then keeps it up to date.
 * Snapshots after the current turn are removed, since Rewind forgets them.
 */
export async function saveTrackerGame(
  db: SqlDatabase,
  id: string,
  game: TrackerGame,
  newId: () => string,
  now: Date = new Date(),
): Promise<void> {
  await db.transaction(async (tx) => {
    await writeTrackerGame(tx, id, game, newId, now);
  });
}

/** saveTrackerGame's writes, for use inside a transaction that's already open. */
export async function writeTrackerGame(
  db: SqlDatabase,
  id: string,
  game: TrackerGame,
  newId: () => string,
  now: Date = new Date(),
): Promise<void> {
  const timestamp = now.toISOString();
  const ended = !unfinished.includes(game.status);
  await db.runAsync(
    `INSERT INTO game (id, played_on, started_at, ended_at, status, winner_seat, starting_life, sync_commander_damage,
       starting_seat, live_state, seat_count, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       ended_at = COALESCE(game.ended_at, excluded.ended_at),
       status = excluded.status,
       winner_seat = excluded.winner_seat,
       sync_commander_damage = excluded.sync_commander_damage,
       starting_seat = excluded.starting_seat,
       live_state = excluded.live_state,
       seat_count = excluded.seat_count,
       updated_at = excluded.updated_at`,
    [
      id,
      localDate(now),
      timestamp,
      ended ? timestamp : null,
      game.status,
      game.status === 'completed' ? (game.winnerSeat ?? null) : null,
      game.startingLife,
      game.syncCommanderDamage ? 1 : 0,
      game.startingSeat,
      JSON.stringify(liveState(game)),
      game.seatCount,
      timestamp,
      timestamp,
    ],
  );
  await db.runAsync('DELETE FROM game_snapshot WHERE game_id = ? AND turn > ?', [id, game.turn]);
  if (ended) await writeEndSnapshot(db, id, game, newId);
  // Players and decks are chosen separately (game-history.ts); the Partner toggle and the seat colors follow the tracker.
  for (let seat = 0; seat < game.seatCount; seat++) {
    await db.runAsync('UPDATE game_seat SET partner = ?, color = ? WHERE game_id = ? AND seat = ?', [
      game.partner[seat] ? 1 : 0,
      game.colors[seat] ?? defaultSeatColors[seat] ?? 'red',
      id,
      seat,
    ]);
  }
  await db.runAsync('DELETE FROM game_seat WHERE game_id = ? AND seat >= ?', [id, game.seatCount]);
  for (const snapshot of Object.values(game.history)) {
    const row = snapshotToRow(newId(), id, snapshot);
    await db.runAsync(
      `INSERT INTO game_snapshot (id, game_id, turn, round, active_seat, life, commander_damage)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (game_id, turn) DO UPDATE SET
         round = excluded.round,
         active_seat = excluded.active_seat,
         life = excluded.life,
         commander_damage = excluded.commander_damage`,
      [row.id, row.game_id, row.turn, row.round, row.active_seat, row.life, row.commander_damage],
    );
  }
}

/** The final life totals and damage, so the replay can finish on them (see endSnapshotToRow). */
async function writeEndSnapshot(db: SqlDatabase, id: string, game: TrackerGame, newId: () => string): Promise<void> {
  const row = endSnapshotToRow(newId(), id, game);
  await db.runAsync(
    `INSERT INTO game_snapshot (id, game_id, turn, round, active_seat, life, commander_damage)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (game_id, turn) DO UPDATE SET
       round = excluded.round,
       active_seat = excluded.active_seat,
       life = excluded.life,
       commander_damage = excluded.commander_damage`,
    [row.id, row.game_id, row.turn, row.round, row.active_seat, row.life, row.commander_damage],
  );
}

/**
 * The most recent game that hasn't ended (being played or paused), ready to
 * pick up where it was left. Returns null if there is none, or if its saved
 * state can't be read.
 */
export async function loadUnfinishedGame(db: SqlDatabase): Promise<{ id: string; game: TrackerGame } | null> {
  const row = await db.getFirstAsync<GameRow>(
    `SELECT * FROM game WHERE status IN ('in_progress', 'paused') AND live_state IS NOT NULL ORDER BY updated_at DESC LIMIT 1`,
    [],
  );
  if (!row?.live_state) return null;
  let state: unknown;
  try {
    state = JSON.parse(row.live_state);
  } catch {
    return null;
  }
  if (!isLiveState(state)) return null;
  const snapshots = await db.getAllAsync<GameSnapshotRow>('SELECT * FROM game_snapshot WHERE game_id = ? ORDER BY turn', [row.id]);
  const history: Record<number, TurnSnapshot> = {};
  for (const snapshot of snapshots) {
    if (snapshot.turn <= state.turn) history[snapshot.turn] = snapshotFromRow(snapshot);
  }
  return {
    id: row.id,
    game: {
      ...state,
      turnTracking: state.turnTracking !== false,
      startingLife: row.starting_life,
      syncCommanderDamage: row.sync_commander_damage === 1,
      startingSeat: row.starting_seat,
      history,
      status: row.status,
    },
  };
}

/**
 * Removes a game that never ended, for Reset and New game: starting over
 * replaces it, so it doesn't show up later as a game that was played.
 * Ended games are kept.
 */
export async function discardUnfinishedGame(db: SqlDatabase, id: string): Promise<void> {
  const row = await db.getFirstAsync<Pick<GameRow, 'status'>>('SELECT status FROM game WHERE id = ?', [id]);
  if (!row || !unfinished.includes(row.status)) return;
  await db.runAsync('DELETE FROM game_snapshot WHERE game_id = ?', [id]);
  await db.runAsync('DELETE FROM game_seat WHERE game_id = ?', [id]);
  await db.runAsync('DELETE FROM game WHERE id = ?', [id]);
}

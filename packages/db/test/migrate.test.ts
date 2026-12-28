import { advanceTurn, changeCommanderDamage, newGame, setPartner } from '@cluestone/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  type GameSnapshotRow,
  commanderDamageToEntries,
  ensureSelfProfile,
  latestVersion,
  migrate,
  migrations,
  readJsonList,
  schemaVersion,
  snapshotFromRow,
  snapshotToRow,
} from '../src';
import { openTestDatabase } from './node-database';

let db: ReturnType<typeof openTestDatabase>;
let ids = 0;
const newId = () => `id-${++ids}`;
const now = '2026-12-13T00:00:00.000Z';

beforeEach(() => {
  db = openTestDatabase();
  ids = 0;
});
afterEach(() => db.close());

describe('migrate', () => {
  it('creates every table and records the schema version', async () => {
    expect(await schemaVersion(db)).toBe(0);
    expect(await migrate(db)).toBe(latestVersion);
    const tables = await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'ps!_%' ESCAPE '!' AND name NOT LIKE 'sqlite!_%' ESCAPE '!' ORDER BY name",
      [],
    );
    expect(tables.map((table) => table.name)).toEqual([
      'app_setting',
      'card_printing',
      'card_role_list',
      'custom_card_role',
      'custom_card_status',
      'deck',
      'deck_card_annotation',
      'deck_entry',
      'deck_maybeboard_category',
      'deck_revision',
      'game',
      'game_member',
      'game_seat',
      'game_snapshot',
      'opponent_deck',
      'oracle_card',
      'profile',
      'sync_state',
    ]);
  });

  it('gives every table a text id primary key, for sync later', async () => {
    await migrate(db);
    const tables = await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'ps!_%' ESCAPE '!' AND name NOT LIKE 'sqlite!_%' ESCAPE '!'", []);
    // sync_state stays on this device and never syncs, so it is keyed by name instead.
    for (const { name } of tables.filter((table) => table.name !== 'sync_state')) {
      const columns = await db.getAllAsync<{ name: string; type: string; pk: number }>(`PRAGMA table_info(${name})`, []);
      expect(columns.filter((column) => column.pk)).toEqual([expect.objectContaining({ name: 'id', type: 'TEXT' })]);
    }
  });

  it('is safe to run again', async () => {
    await migrate(db);
    expect(await migrate(db)).toBe(latestVersion);
  });

  it('rolls back a failing migration and keeps the last good version', async () => {
    const broken = [...migrations, { version: latestVersion + 1, name: 'Broken', sql: 'CREATE TABLE ok (id TEXT); NOT SQL;' }];
    await expect(migrate(db, broken)).rejects.toThrow();
    expect(await schemaVersion(db)).toBe(latestVersion);
    expect(await db.getFirstAsync("SELECT name FROM sqlite_master WHERE name = 'ok'", [])).toBeNull();
  });

  it('refuses a database from a newer app', async () => {
    await db.execAsync('PRAGMA user_version = 999;');
    await expect(migrate(db)).rejects.toThrow(/newer version/);
  });

  it('refuses migrations out of order', async () => {
    await expect(migrate(db, [{ version: 2, name: 'Skipped one', sql: '' }])).rejects.toThrow(/numbered/);
  });
});

describe('schema rules', () => {
  beforeEach(async () => {
    await migrate(db);
  });

  it('creates one self profile on first run and reuses it', async () => {
    const first = await ensureSelfProfile(db, newId, () => new Date(now));
    const second = await ensureSelfProfile(db, newId);
    expect(first).toMatchObject({ id: 'id-1', kind: 'self', display_name: 'You', created_at: now });
    expect(second.id).toBe(first.id);
    await expect(
      db.runAsync("INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES ('x', 'self', 'Two', ?, ?)", [now, now]),
    ).rejects.toThrow(/UNIQUE/);
  });

  it('enforces deck names, statuses and bracket levels', async () => {
    const profile = await ensureSelfProfile(db, newId);
    const insert = (name: string, status: string, bracket: number | null) =>
      db.runAsync(
        'INSERT INTO deck (id, profile_id, name, status, bracket_level, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [newId(), profile.id, name, status, bracket, now, now],
      );
    await insert('Moth-Eaten', 'ready', 3);
    await expect(insert('x'.repeat(65), 'ready', 3)).rejects.toThrow(/CHECK/);
    await expect(insert('Deck', 'finished', 3)).rejects.toThrow(/CHECK/);
    await expect(insert('Deck', 'wip', 6)).rejects.toThrow(/CHECK/);
  });

  it('deletes a deck with its revisions, entries and annotations', async () => {
    const profile = await ensureSelfProfile(db, newId);
    await db.runAsync("INSERT INTO deck (id, profile_id, name, created_at, updated_at) VALUES ('d', ?, 'Deck', ?, ?)", [profile.id, now, now]);
    await db.runAsync("INSERT INTO deck_revision (id, deck_id, number, created_at) VALUES ('r', 'd', 1, ?)", [now]);
    await db.runAsync("INSERT INTO deck_entry (id, revision_id, printing_id, quantity, commander) VALUES ('e', 'r', 'p', 1, 1)", []);
    await db.runAsync("INSERT INTO deck_card_annotation (id, deck_id, oracle_id, statuses) VALUES ('a', 'd', 'o', '[\"owned\"]')", []);
    await db.runAsync("DELETE FROM deck WHERE id = 'd'", []);
    for (const table of ['deck_revision', 'deck_entry', 'deck_card_annotation']) {
      expect(await db.getFirstAsync(`SELECT id FROM ${table}`, [])).toBeNull();
    }
  });

  it('accepts overlapping seat colors (the account checks them) and keeps a winner only on completed games', async () => {
    const profile = await ensureSelfProfile(db, newId);
    await db.runAsync("INSERT INTO game (id, played_on, created_at, updated_at) VALUES ('g', '2026-12-13', ?, ?)", [now, now]);
    const seat = (seat: number, color: string) =>
      db.runAsync('INSERT INTO game_seat (id, game_id, seat, profile_id, color) VALUES (?, ?, ?, ?, ?)', [newId(), 'g', seat, profile.id, color]);
    await seat(0, 'red');
    // The device lets colors overlap for a moment while a sync is stored; the account enforces uniqueness.
    await seat(1, 'red');
    await expect(seat(1, 'pink')).rejects.toThrow(/CHECK/);
    await expect(db.runAsync("UPDATE game SET winner_seat = 0 WHERE id = 'g'", [])).rejects.toThrow(/CHECK/);
    await db.runAsync("UPDATE game SET status = 'completed', winner_seat = 0 WHERE id = 'g'", []);
  });
});

describe('snapshots', () => {
  it('round-trips a tracker snapshot through a game_snapshot row', async () => {
    await migrate(db);
    let game = setPartner(newGame({ seatCount: 3, startingSeat: 0 }), 2, true);
    game = changeCommanderDamage(game, 0, 2, 1, 4);
    game = changeCommanderDamage(game, 1, 0, 0, 9);
    game = advanceTurn(game);
    const snapshot = game.history[2]!;
    const row = snapshotToRow('s', 'g', snapshot);
    expect(JSON.parse(row.commander_damage)).toEqual([
      { receiving_seat: 0, source_seat: 2, commander: 2, amount: 4 },
      { receiving_seat: 1, source_seat: 0, commander: 1, amount: 9 },
    ]);
    await db.runAsync("INSERT INTO game (id, played_on, created_at, updated_at) VALUES ('g', '2026-12-13', ?, ?)", [now, now]);
    await db.runAsync(
      'INSERT INTO game_snapshot (id, game_id, turn, round, active_seat, life, commander_damage) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [row.id, row.game_id, row.turn, row.round, row.active_seat, row.life, row.commander_damage],
    );
    const stored = await db.getFirstAsync<GameSnapshotRow>("SELECT * FROM game_snapshot WHERE id = 's'", []);
    expect(snapshotFromRow(stored!)).toEqual(snapshot);
  });

  it('stores only non-zero damage', () => {
    expect(commanderDamageToEntries(newGame({ seatCount: 2, startingSeat: 0 }).commanderDamage)).toEqual([]);
  });
});

describe('readJsonList', () => {
  it('reads lists of strings and tolerates bad values', () => {
    expect(readJsonList('["W","U",3]')).toEqual(['W', 'U']);
    expect(readJsonList('{')).toEqual([]);
    expect(readJsonList(null)).toEqual([]);
    expect(readJsonList('{"a":1}')).toEqual([]);
  });
});

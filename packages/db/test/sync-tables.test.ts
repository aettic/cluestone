import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { PowerSyncDatabase, Schema } from '@powersync/node';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { type SqlDatabase, fromPowerSync, migrate, migrations, putStatement, rawTables, startRecordingChanges, stopRecordingChanges, syncTables } from '../src';

// These tests always use PowerSync's own database: recording changes needs its SQLite extension.
let powersync: PowerSyncDatabase;
let db: SqlDatabase;
let file: string;

beforeEach(async () => {
  file = `cluestone-sync-test-${randomUUID()}.db`;
  const schema = new Schema({});
  schema.withRawTables(rawTables() as never);
  powersync = new PowerSyncDatabase({ schema, database: { dbFilename: file, dbLocation: tmpdir() } });
  db = fromPowerSync(powersync);
});
afterEach(async () => {
  await powersync.close();
  for (const suffix of ['', '-wal', '-shm']) rmSync(`${tmpdir()}/${file}${suffix}`, { force: true });
});

const toJson = (table: { name: string; schema: unknown }) => Schema.rawTableToJson(table as never);
const at = '2026-12-14T00:00:00.000Z';
const profile = randomUUID();

async function addDeck(target: SqlDatabase, id = randomUUID()) {
  await target.runAsync("INSERT INTO deck (id, profile_id, name, created_at, updated_at) VALUES (?, ?, 'Deck', ?, ?)", [id, profile, at, at]);
  return id;
}

async function crud() {
  const batch = await powersync.getCrudBatch(100);
  return batch?.crud ?? [];
}

describe('migration 7 (prepare for sync)', () => {
  it('keeps existing rows, settings and cascading deletes', async () => {
    await migrate(db, migrations.slice(0, 6));
    await db.runAsync("INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES (?, 'self', 'You', ?, ?)", [profile, at, at]);
    const deck = await addDeck(db);
    const revision = randomUUID();
    await db.runAsync('INSERT INTO deck_revision (id, deck_id, number, created_at) VALUES (?, ?, 1, ?)', [revision, deck, at]);
    await db.runAsync("INSERT INTO app_setting (key, value) VALUES ('showArchivedDecks', 'true')", []);

    await migrate(db);

    expect(await db.getAllAsync('SELECT id FROM deck_revision', [])).toHaveLength(1);
    const setting = await db.getFirstAsync<{ id: string; value: string }>("SELECT id, value FROM app_setting WHERE key = 'showArchivedDecks'", []);
    expect(setting?.value).toBe('true');
    expect(setting?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    await db.runAsync('DELETE FROM deck WHERE id = ?', [deck]);
    expect(await db.getAllAsync('SELECT id FROM deck_revision', [])).toHaveLength(0);
  });

  it('lets a child row arrive before its parent within one transaction', async () => {
    await migrate(db);
    await db.runAsync("INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES (?, 'self', 'You', ?, ?)", [profile, at, at]);
    const deck = randomUUID();
    await db.transaction(async (tx) => {
      await tx.runAsync('INSERT INTO deck_revision (id, deck_id, number, created_at) VALUES (?, ?, 1, ?)', [randomUUID(), deck, at]);
      await addDeck(tx, deck);
    });
    await expect(db.runAsync('INSERT INTO deck_revision (id, deck_id, number, created_at) VALUES (?, ?, 1, ?)', [randomUUID(), randomUUID(), at])).rejects.toThrow();
  });
});

describe('recording changes for upload', () => {
  beforeEach(async () => {
    await migrate(db);
    await db.runAsync("INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES (?, 'self', 'You', ?, ?)", [profile, at, at]);
  });

  it('records nothing until sync is on, then every insert, update and delete', async () => {
    const before = await addDeck(db);
    expect(await crud()).toHaveLength(0);

    await startRecordingChanges(db, toJson);
    const deck = await addDeck(db);
    await db.runAsync("UPDATE deck SET name = 'Renamed' WHERE id = ?", [deck]);
    await db.runAsync('DELETE FROM deck WHERE id = ?', [before]);

    const entries = await crud();
    expect(entries.map((entry) => `${entry.op} ${entry.table} ${entry.id}`)).toEqual([`PUT deck ${deck}`, `PATCH deck ${deck}`, `DELETE deck ${before}`]);
    expect(entries[0]!.opData).toMatchObject({ name: 'Deck', profile_id: profile });
    expect(entries[1]!.opData).toMatchObject({ name: 'Renamed' });
  });

  it('can be started twice at once (phone waking while the token renews) and records each change once', async () => {
    await Promise.all([startRecordingChanges(db, toJson), startRecordingChanges(db, toJson), startRecordingChanges(db, toJson)]);
    const deck = await addDeck(db);
    expect((await crud()).map((entry) => `${entry.op} ${entry.id}`)).toEqual([`PUT ${deck}`]);
  });

  it('stops recording when sync is turned off', async () => {
    await startRecordingChanges(db, toJson);
    await stopRecordingChanges(db);
    await addDeck(db);
    expect(await crud()).toHaveLength(0);
  });

  it('does not record local-only columns', async () => {
    await startRecordingChanges(db, toJson);
    const game = randomUUID();
    await db.runAsync("INSERT INTO game (id, played_on, status, live_state, created_at, updated_at) VALUES (?, '2026-12-14', 'in_progress', '{\"x\":1}', ?, ?)", [game, at, at]);
    const [entry] = await crud();
    expect(entry?.opData).not.toHaveProperty('live_state');
  });
});

describe('storing rows that came down from the account', () => {
  it('updates in place, so children and local-only columns survive', async () => {
    await migrate(db);
    await db.runAsync("INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES (?, 'self', 'You', ?, ?)", [profile, at, at]);
    const deck = await addDeck(db);
    await db.runAsync('INSERT INTO deck_revision (id, deck_id, number, created_at) VALUES (?, ?, 1, ?)', [randomUUID(), deck, at]);
    const game = randomUUID();
    await db.runAsync("INSERT INTO game (id, played_on, status, live_state, created_at, updated_at) VALUES (?, '2026-12-14', 'in_progress', '{\"x\":1}', ?, ?)", [game, at, at]);

    const apply = async (table: string, row: Record<string, unknown>) => {
      const spec = syncTables.find((candidate) => candidate.name === table)!;
      const { sql, params } = putStatement(spec);
      const values = params.flatMap((param) => (typeof param === 'string' ? [] : [row[param.Column] ?? null]));
      await db.runAsync(sql, values as never[]);
    };
    await apply('deck', { id: deck, profile_id: profile, name: 'From server', status: 'wip', theorycrafted: 0, tags: '[]', created_at: at, updated_at: at });
    await apply('game', { id: game, played_on: '2026-12-14', status: 'in_progress', starting_life: 40, sync_commander_damage: 1, starting_seat: 0, created_at: at, updated_at: at });

    expect((await db.getFirstAsync<{ name: string }>('SELECT name FROM deck WHERE id = ?', [deck]))?.name).toBe('From server');
    expect(await db.getAllAsync('SELECT id FROM deck_revision', [])).toHaveLength(1);
    expect((await db.getFirstAsync<{ live_state: string }>('SELECT live_state FROM game WHERE id = ?', [game]))?.live_state).toBe('{"x":1}');
  });

  it("stores the account's own profile as 'self'", async () => {
    await migrate(db);
    await db.runAsync("INSERT INTO sync_state (key, value) VALUES ('sync_user', 'me')", []);
    const spec = syncTables.find((candidate) => candidate.name === 'profile')!;
    const { sql, params } = putStatement(spec);
    const row: Record<string, unknown> = { id: profile, owner_id: 'me', account_id: 'me', kind: 'account', display_name: 'Taylor', created_at: at, updated_at: at };
    await db.runAsync(sql, params.flatMap((param) => (typeof param === 'string' ? [] : [row[param.Column] ?? null])) as never[]);
    expect((await db.getFirstAsync<{ kind: string }>('SELECT kind FROM profile WHERE id = ?', [profile]))?.kind).toBe('self');
  });

  it("stores another account's profile as a guest, so a device keeps one 'you'", async () => {
    await migrate(db);
    await db.runAsync("INSERT INTO sync_state (key, value) VALUES ('sync_user', 'me')", []);
    await db.runAsync("INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES ('mine', 'self', 'You', ?, ?)", [at, at]);
    const spec = syncTables.find((candidate) => candidate.name === 'profile')!;
    const { sql, params } = putStatement(spec);
    const row: Record<string, unknown> = { id: profile, owner_id: 'them', account_id: 'them', kind: 'account', display_name: 'Taylor', created_at: at, updated_at: at };
    await db.runAsync(sql, params.flatMap((param) => (typeof param === 'string' ? [] : [row[param.Column] ?? null])) as never[]);
    const stored = await db.getFirstAsync<{ kind: string; owner_id: string }>('SELECT kind, owner_id FROM profile WHERE id = ?', [profile]);
    expect(stored).toEqual({ kind: 'guest', owner_id: 'them' });
  });

  it('never records changes to what only comes down (game_member)', async () => {
    await migrate(db);
    await startRecordingChanges(db, toJson);
    await db.runAsync("INSERT INTO game_member (id, game_id, user_id, status) VALUES ('m', 'g', 'u', 'pending')", []);
    expect(await crud()).toHaveLength(0);
  });
});

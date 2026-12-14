/**
 * Runs the upload code against a real Supabase (the local one: `npm run db:start` plus the auth and
 * API services). Skipped unless SUPABASE_TEST_URL and SUPABASE_TEST_KEY are set, for example:
 *   SUPABASE_TEST_URL=http://127.0.0.1:54321 SUPABASE_TEST_KEY=<publishable key> npx vitest run
 */
import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { type SqlDatabase, fromPowerSync, migrate, rawTables, startRecordingChanges } from '@cluestone/db';
import { PowerSyncDatabase, Schema } from '@powersync/node';
import { type SupabaseClient, createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { planSetup, sendChange, uploadEverything } from '../src';

const url = process.env.SUPABASE_TEST_URL;
const key = process.env.SUPABASE_TEST_KEY;
const toJson = (table: { name: string; schema: unknown }) => Schema.rawTableToJson(table as never);
const at = '2026-12-14T00:00:00.000Z';

const files: string[] = [];
let opened: PowerSyncDatabase[] = [];

async function openDevice(): Promise<{ db: SqlDatabase; powersync: PowerSyncDatabase }> {
  const file = `cluestone-server-test-${randomUUID()}.db`;
  files.push(file);
  const schema = new Schema({});
  schema.withRawTables(rawTables() as never);
  const powersync = new PowerSyncDatabase({ schema, database: { dbFilename: file, dbLocation: tmpdir() } });
  opened.push(powersync);
  const db = fromPowerSync(powersync);
  await migrate(db);
  return { db, powersync };
}

async function signUp(): Promise<{ supabase: SupabaseClient; userId: string }> {
  const supabase = createClient(url!, key!, { auth: { persistSession: false } });
  const { data, error } = await supabase.auth.signUp({ email: `sync-${randomUUID()}@example.com`, password: 'a-long-test-password-1' });
  if (error || !data.user || !data.session) throw error ?? new Error('Sign-up gave no session');
  return { supabase, userId: data.user.id };
}

afterAll(async () => {
  await Promise.all(opened.map((powersync) => powersync.close()));
  for (const file of files) for (const suffix of ['', '-wal', '-shm']) rmSync(`${tmpdir()}/${file}${suffix}`, { force: true });
});

describe.skipIf(!url || !key)('against a real Supabase', () => {
  let me: Awaited<ReturnType<typeof signUp>>;
  let device: Awaited<ReturnType<typeof openDevice>>;
  const ids = { self: randomUUID(), friend: randomUUID(), deck: randomUUID(), revision: randomUUID(), game: randomUUID(), seat0: randomUUID(), seat1: randomUUID() };

  beforeAll(async () => {
    me = await signUp();
    device = await openDevice();
    const { db } = device;
    await db.runAsync("INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES (?, 'self', 'Me', ?, ?)", [ids.self, at, at]);
    await db.runAsync("INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES (?, 'guest', 'Friend', ?, ?)", [ids.friend, at, at]);
    await db.runAsync("INSERT INTO deck (id, profile_id, name, theorycrafted, created_at, updated_at) VALUES (?, ?, 'Atraxa', 1, ?, ?)", [ids.deck, ids.self, at, at]);
    await db.runAsync('INSERT INTO deck_revision (id, deck_id, number, created_at) VALUES (?, ?, 1, ?)', [ids.revision, ids.deck, at]);
    await db.runAsync("INSERT INTO deck_entry (id, revision_id, printing_id, quantity, commander) VALUES (?, ?, ?, 1, 1)", [randomUUID(), ids.revision, randomUUID()]);
    await db.runAsync("INSERT INTO app_setting (id, key, value) VALUES (?, 'showArchivedDecks', 'true')", [randomUUID()]);
    await db.runAsync("INSERT INTO game (id, played_on, status, winner_seat, seat_count, created_at, updated_at) VALUES (?, '2026-12-14', 'completed', 0, 2, ?, ?)", [ids.game, at, at]);
    await db.runAsync("INSERT INTO game_seat (id, game_id, seat, profile_id, deck_revision_id, color, partner) VALUES (?, ?, 0, ?, ?, 'red', 0)", [ids.seat0, ids.game, ids.self, ids.revision]);
    await db.runAsync("INSERT INTO game_seat (id, game_id, seat, profile_id, color, partner, journal) VALUES (?, ?, 1, ?, 'blue', 0, 'notes')", [ids.seat1, ids.game, ids.friend]);
  });

  it('plans an upload for a new account, and uploads everything with the right shapes', async () => {
    expect(await planSetup(device.db, me.supabase, me.userId)).toEqual({ kind: 'upload' });
    await uploadEverything(device.db, me.supabase, me.userId, false);

    const profiles = await me.supabase.from('profile').select('id, kind, account_id, owner_id').order('kind');
    expect(profiles.error).toBeNull();
    expect(profiles.data).toEqual(
      expect.arrayContaining([
        { id: ids.self, kind: 'account', account_id: me.userId, owner_id: me.userId },
        expect.objectContaining({ id: ids.friend, kind: 'guest', owner_id: me.userId }),
      ]),
    );
    const deck = await me.supabase.from('deck').select('name, theorycrafted').eq('id', ids.deck).single();
    expect(deck.data).toEqual({ name: 'Atraxa', theorycrafted: true });
    const game = await me.supabase.from('game').select('created_by, status').eq('id', ids.game).single();
    expect(game.data).toEqual({ created_by: me.userId, status: 'completed' });
    expect((await me.supabase.from('game_seat').select('id').eq('game_id', ids.game)).data).toHaveLength(2);
    expect((await me.supabase.from('app_setting').select('key')).data).toEqual([{ key: 'showArchivedDecks' }]);
  });

  it('plans "send what is missing" on a device the account already knows, and does not overwrite', async () => {
    expect(await planSetup(device.db, me.supabase, me.userId)).toEqual({ kind: 'upload-missing' });
    await me.supabase.from('deck').update({ name: 'Renamed elsewhere' }).eq('id', ids.deck);
    await uploadEverything(device.db, me.supabase, me.userId, true);
    expect((await me.supabase.from('deck').select('name').eq('id', ids.deck).single()).data?.name).toBe('Renamed elsewhere');
  });

  it('sends recorded changes: add, change and remove', async () => {
    const { db, powersync } = device;
    await startRecordingChanges(db, toJson);
    const added = randomUUID();
    await db.runAsync("INSERT INTO deck (id, profile_id, name, created_at, updated_at) VALUES (?, ?, 'New deck', ?, ?)", [added, ids.self, at, at]);
    await db.runAsync("UPDATE deck SET name = 'Better name', theorycrafted = 1 WHERE id = ?", [added]);
    await db.runAsync("UPDATE profile SET display_name = 'Taylor' WHERE id = ?", [ids.self]);
    await db.runAsync('DELETE FROM game_seat WHERE id = ?', [ids.seat1]);

    for (let batch = await powersync.getNextCrudTransaction(); batch; batch = await powersync.getNextCrudTransaction()) {
      for (const entry of batch.crud) {
        const refusal = await sendChange(me.supabase, { op: entry.op as 'PUT', table: entry.table, id: entry.id, opData: entry.opData }, me.userId);
        expect(refusal).toBeNull();
      }
      await batch.complete();
    }
    expect((await me.supabase.from('deck').select('name, theorycrafted').eq('id', added).single()).data).toEqual({ name: 'Better name', theorycrafted: true });
    expect((await me.supabase.from('profile').select('display_name, kind').eq('id', ids.self).single()).data).toEqual({ display_name: 'Taylor', kind: 'account' });
    expect((await me.supabase.from('game_seat').select('id').eq('game_id', ids.game)).data).toHaveLength(1);
  });

  it('reports a refused change instead of throwing, and retries only network trouble', async () => {
    const refusal = await sendChange(me.supabase, { op: 'PUT', table: 'deck', id: randomUUID(), opData: { profile_id: randomUUID(), name: 'Orphan', created_at: at, updated_at: at } }, me.userId);
    expect(refusal?.code).toBe('23503');
    const offline = createClient('http://127.0.0.1:9', key!, { auth: { persistSession: false } });
    await expect(sendChange(offline, { op: 'DELETE', table: 'deck', id: randomUUID() }, me.userId)).rejects.toThrow();
  });

  it('plans a download for an empty second device, and a merge when both have data', async () => {
    const second = await openDevice();
    await second.db.runAsync("INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES (?, 'self', 'You', ?, ?)", [randomUUID(), at, at]);
    expect(await planSetup(second.db, me.supabase, me.userId)).toEqual({ kind: 'download' });
    await second.db.runAsync("INSERT INTO opponent_deck (id, guest_profile_id, name, created_at, updated_at) VALUES (?, ?, 'x', ?, ?)", [randomUUID(), randomUUID(), at, at]).catch(() => {});
    const self = (await second.db.getFirstAsync<{ id: string }>("SELECT id FROM profile WHERE kind = 'self'", []))!.id;
    await second.db.runAsync("INSERT INTO deck (id, profile_id, name, created_at, updated_at) VALUES (?, ?, 'Local deck', ?, ?)", [randomUUID(), self, at, at]);
    expect(await planSetup(second.db, me.supabase, me.userId)).toEqual({ kind: 'merge-needed' });
    opened = opened.filter(Boolean);
  });
});

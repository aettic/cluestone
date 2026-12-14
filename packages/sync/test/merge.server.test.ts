/**
 * The first-sign-in merge against a real Supabase. Skipped unless SUPABASE_TEST_URL and
 * SUPABASE_TEST_KEY are set (see server.test.ts).
 */
import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { type SqlDatabase, fromPowerSync, migrate, rawTables } from '@cluestone/db';
import { PowerSyncDatabase, Schema } from '@powersync/node';
import { type SupabaseClient, createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { applyMerge, describeMerge, matchName, planMerge, planSetup, uploadEverything } from '../src';

const url = process.env.SUPABASE_TEST_URL;
const key = process.env.SUPABASE_TEST_KEY;
const at = '2026-12-14T00:00:00.000Z';
const files: string[] = [];
const opened: PowerSyncDatabase[] = [];

async function openDevice(): Promise<SqlDatabase> {
  const file = `cluestone-merge-test-${randomUUID()}.db`;
  files.push(file);
  const schema = new Schema({});
  schema.withRawTables(rawTables() as never);
  const powersync = new PowerSyncDatabase({ schema, database: { dbFilename: file, dbLocation: tmpdir() } });
  opened.push(powersync);
  const db = fromPowerSync(powersync);
  await migrate(db);
  return db;
}

afterAll(async () => {
  await Promise.all(opened.map((powersync) => powersync.close()));
  for (const file of files) for (const suffix of ['', '-wal', '-shm']) rmSync(`${tmpdir()}/${file}${suffix}`, { force: true });
});

describe('matchName', () => {
  it('ignores case, spacing and curly quotes', () => {
    expect(matchName('  The Fool’s   Journey ')).toBe(matchName("the fool's journey"));
    expect(matchName('Atraxa')).not.toBe(matchName('Atraxa 2'));
  });
});

describe('describeMerge', () => {
  it('reads like the Obsidian import report', () => {
    expect(describeMerge({ gamesAdded: 12, decksAdded: 1, decksMerged: 2, friendsAdded: 1, friendsMatched: 0 })).toBe('12 games added, 1 deck added, 2 decks merged, 1 friend added');
    expect(describeMerge({ gamesAdded: 0, decksAdded: 0, decksMerged: 0, friendsAdded: 0, friendsMatched: 0 })).toBe('Nothing needed adding.');
  });
});

describe.skipIf(!url || !key)('merging a device into an account that has data', () => {
  let supabase: SupabaseClient;
  let userId: string;
  const a = { self: randomUUID(), sam: randomUUID(), samDeck: randomUUID(), deck: randomUUID(), r1: randomUUID(), r2: randomUUID(), game: randomUUID(), seatMe: randomUUID(), seatSam: randomUUID(), note: randomUUID(), group: randomUUID(), status: randomUUID() };
  const b = { self: randomUUID(), sam: randomUUID(), samDeck: randomUUID(), deck: randomUUID(), r1: randomUUID(), other: randomUUID(), otherRev: randomUUID(), game: randomUUID(), seatMe: randomUUID(), seatSam: randomUUID(), note: randomUUID(), note2: randomUUID(), group: randomUUID(), status: randomUUID(), setting: randomUUID() };
  let deviceB: SqlDatabase;
  const oracle1 = randomUUID();
  const oracle2 = randomUUID();

  beforeAll(async () => {
    supabase = createClient(url!, key!, { auth: { persistSession: false } });
    const { data, error } = await supabase.auth.signUp({ email: `merge-${randomUUID()}@example.com`, password: 'a-long-test-password-1' });
    if (error || !data.user) throw error ?? new Error('no user');
    userId = data.user.id;

    // Device A: the account's first device.
    const deviceA = await openDevice();
    const run = (db: SqlDatabase, sql: string, params: (string | number | null)[] = []) => db.runAsync(sql, params);
    await run(deviceA, "INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES (?, 'self', 'Taylor', ?, ?)", [a.self, at, at]);
    await run(deviceA, "INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES (?, 'guest', 'Sam', ?, ?)", [a.sam, at, at]);
    await run(deviceA, "INSERT INTO opponent_deck (id, guest_profile_id, name, created_at, updated_at) VALUES (?, ?, 'Goblins', ?, ?)", [a.samDeck, a.sam, at, at]);
    await run(deviceA, "INSERT INTO deck (id, profile_id, name, created_at, updated_at) VALUES (?, ?, 'Atraxa', ?, ?)", [a.deck, a.self, at, at]);
    await run(deviceA, 'INSERT INTO deck_revision (id, deck_id, number, created_at) VALUES (?, ?, 1, ?), (?, ?, 2, ?)', [a.r1, a.deck, at, a.r2, a.deck, at]);
    await run(deviceA, "INSERT INTO deck_entry (id, revision_id, printing_id, quantity) VALUES (?, ?, 'p1', 1), (?, ?, 'p2', 1)", [randomUUID(), a.r2, randomUUID(), a.r2]);
    await run(deviceA, "INSERT INTO deck_maybeboard_category (id, deck_id, name, position) VALUES (?, ?, 'Rituals', 0)", [a.group, a.deck]);
    await run(deviceA, "INSERT INTO deck_card_annotation (id, deck_id, oracle_id, statuses, note) VALUES (?, ?, ?, '[\"Owned\"]', 'Account note')", [a.note, a.deck, oracle1]);
    await run(deviceA, "INSERT INTO custom_card_status (id, profile_id, label) VALUES (?, ?, 'Wanted')", [a.status, a.self]);
    await run(deviceA, "INSERT INTO app_setting (id, key, value) VALUES (?, 'showArchivedDecks', 'true')", [randomUUID()]);
    await run(deviceA, "INSERT INTO game (id, played_on, status, winner_seat, seat_count, created_at, updated_at) VALUES (?, '2026-12-01', 'completed', 0, 2, ?, ?)", [a.game, at, at]);
    await run(deviceA, "INSERT INTO game_seat (id, game_id, seat, profile_id, deck_revision_id, color) VALUES (?, ?, 0, ?, ?, 'red')", [a.seatMe, a.game, a.self, a.r2]);
    await run(deviceA, "INSERT INTO game_seat (id, game_id, seat, profile_id, opponent_deck_id, color) VALUES (?, ?, 1, ?, ?, 'blue')", [a.seatSam, a.game, a.sam, a.samDeck]);
    await uploadEverything(deviceA, supabase, userId, false);

    // Device B: made before signing in, with the same deck and friend under slightly different names.
    deviceB = await openDevice();
    await run(deviceB, "INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES (?, 'self', 'You', ?, ?)", [b.self, at, at]);
    await run(deviceB, "INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES (?, 'guest', 'sam ', ?, ?)", [b.sam, at, at]);
    await run(deviceB, "INSERT INTO opponent_deck (id, guest_profile_id, name, created_at, updated_at) VALUES (?, ?, 'goblins', ?, ?)", [b.samDeck, b.sam, at, at]);
    await run(deviceB, "INSERT INTO deck (id, profile_id, name, created_at, updated_at) VALUES (?, ?, 'ATRAXA', ?, ?), (?, ?, 'Other deck', ?, ?)", [b.deck, b.self, at, at, b.other, b.self, at, at]);
    await run(deviceB, 'INSERT INTO deck_revision (id, deck_id, number, created_at) VALUES (?, ?, 1, ?), (?, ?, 1, ?)', [b.r1, b.deck, at, b.otherRev, b.other, at]);
    await run(deviceB, "INSERT INTO deck_maybeboard_category (id, deck_id, name, position) VALUES (?, ?, 'rituals', 0)", [b.group, b.deck]);
    await run(deviceB, "INSERT INTO deck_card_annotation (id, deck_id, oracle_id, statuses, note, maybeboard_category_id) VALUES (?, ?, ?, '[\"Proxy\"]', 'Device note', ?)", [b.note, b.deck, oracle1, b.group]);
    await run(deviceB, "INSERT INTO deck_card_annotation (id, deck_id, oracle_id, note, maybeboard_category_id) VALUES (?, ?, ?, 'Only here', ?)", [b.note2, b.deck, oracle2, b.group]);
    await run(deviceB, "INSERT INTO custom_card_status (id, profile_id, label) VALUES (?, ?, 'wanted')", [b.status, b.self]);
    await run(deviceB, "INSERT INTO app_setting (id, key, value) VALUES (?, 'showArchivedDecks', 'false')", [b.setting]);
    await run(deviceB, "INSERT INTO game (id, played_on, status, winner_seat, seat_count, created_at, updated_at) VALUES (?, '2026-12-05', 'completed', 1, 2, ?, ?)", [b.game, at, at]);
    await run(deviceB, "INSERT INTO game_seat (id, game_id, seat, profile_id, deck_revision_id, color) VALUES (?, ?, 0, ?, ?, 'red')", [b.seatMe, b.game, b.self, b.r1]);
    await run(deviceB, "INSERT INTO game_seat (id, game_id, seat, profile_id, opponent_deck_id, color) VALUES (?, ?, 1, ?, ?, 'blue')", [b.seatSam, b.game, b.sam, b.samDeck]);
  });

  it('finds the decks to decide on, and merges the rest by itself', async () => {
    expect(await planSetup(deviceB, supabase, userId)).toEqual({ kind: 'merge-needed' });
    const plan = await planMerge(deviceB, supabase, userId);
    expect(plan.pairs).toEqual([{ localId: b.deck, accountId: a.deck, name: 'ATRAXA', localGames: 1, localCards: 0, accountCards: 2 }]);
  });

  it('merges: the account wins, this device is added, nothing doubles', async () => {
    const report = await applyMerge(deviceB, supabase, userId, { [b.deck]: 'merge' });
    expect(report).toEqual({ gamesAdded: 1, decksMerged: 1, decksAdded: 1, friendsMatched: 1, friendsAdded: 0 });

    const ids = async (table: string) => (await deviceB.getAllAsync<{ id: string }>(`SELECT id FROM ${table} ORDER BY id`, [])).map((row) => row.id).sort();
    expect((await deviceB.getFirstAsync<{ id: string }>("SELECT id FROM profile WHERE kind = 'self'", []))?.id).toBe(a.self);
    // The account's deck is here too (a stand-in until the download), and this device's own copy of it is gone.
    expect(await ids('deck')).toEqual([a.deck, b.other].sort());
    expect(await ids('opponent_deck')).toEqual([a.samDeck]);
    expect(await deviceB.getAllAsync('SELECT id FROM custom_card_status', [])).toHaveLength(0);
    expect(await deviceB.getAllAsync('SELECT id FROM app_setting', [])).toHaveLength(0);
    const seats = await deviceB.getAllAsync<{ id: string; profile_id: string; deck_revision_id: string | null; opponent_deck_id: string | null }>('SELECT id, profile_id, deck_revision_id, opponent_deck_id FROM game_seat', []);
    expect(seats.find((seat) => seat.id === b.seatMe)).toEqual({ id: b.seatMe, profile_id: a.self, deck_revision_id: a.r2, opponent_deck_id: null });
    expect(seats.find((seat) => seat.id === b.seatSam)).toEqual({ id: b.seatSam, profile_id: a.sam, deck_revision_id: null, opponent_deck_id: a.samDeck });
    const moved = await deviceB.getAllAsync<{ oracle_id: string; deck_id: string }>('SELECT oracle_id, deck_id FROM deck_card_annotation', []);
    expect(moved).toEqual([{ oracle_id: oracle2, deck_id: a.deck }]);

    // What reaches the account.
    await uploadEverything(deviceB, supabase, userId, true);
    const decks = await supabase.from('deck').select('id, name').order('name');
    expect(decks.data?.map((row) => row.name).sort()).toEqual(['Atraxa', 'Other deck']);
    const games = await supabase.from('game').select('id');
    expect(games.data?.map((row) => row.id).sort()).toEqual([a.game, b.game].sort());
    expect((await supabase.from('profile').select('id').eq('kind', 'account')).data).toHaveLength(1);
    expect((await supabase.from('profile').select('id').eq('kind', 'guest')).data).toHaveLength(1);
    expect((await supabase.from('opponent_deck').select('id')).data).toHaveLength(1);
    const notes = await supabase.from('deck_card_annotation').select('oracle_id, statuses, note').eq('deck_id', a.deck).order('oracle_id');
    const byOracle = Object.fromEntries((notes.data ?? []).map((row) => [row.oracle_id, row]));
    expect(byOracle[oracle1]).toEqual({ oracle_id: oracle1, statuses: JSON.stringify(['Owned', 'Proxy']), note: 'Account note\n\nDevice note' });
    expect(byOracle[oracle2]?.note).toBe('Only here');
    expect((await supabase.from('app_setting').select('value').eq('key', 'showArchivedDecks').single()).data?.value).toBe('true');
    expect((await supabase.from('custom_card_status').select('id')).data).toHaveLength(1);
    expect((await supabase.from('deck_maybeboard_category').select('id')).data).toHaveLength(1);
    // The game from this device now points at the account's list, so it is on the account too.
    const seatRows = await supabase.from('game_seat').select('deck_revision_id').eq('game_id', b.game).eq('seat', 0).single();
    expect(seatRows.data?.deck_revision_id).toBe(a.r2);
    expect(await planSetup(deviceB, supabase, userId)).toEqual({ kind: 'upload-missing' });
  });

  it('keeps both decks when asked, and a second device with no matching decks needs no choices', async () => {
    const deviceC = await openDevice();
    const self = randomUUID();
    const deck = randomUUID();
    const revision = randomUUID();
    const other = randomUUID();
    await deviceC.runAsync("INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES (?, 'self', 'You', ?, ?)", [self, at, at]);
    await deviceC.runAsync("INSERT INTO deck (id, profile_id, name, created_at, updated_at) VALUES (?, ?, 'Atraxa', ?, ?), (?, ?, 'Brand new', ?, ?)", [deck, self, at, at, other, self, at, at]);
    await deviceC.runAsync('INSERT INTO deck_revision (id, deck_id, number, created_at) VALUES (?, ?, 1, ?), (?, ?, 1, ?)', [revision, deck, at, randomUUID(), other, at]);
    const plan = await planMerge(deviceC, supabase, userId);
    expect(plan.pairs.map((pair) => pair.localId)).toEqual([deck]);

    const report = await applyMerge(deviceC, supabase, userId, { [deck]: 'keep-both' });
    expect(report).toMatchObject({ decksMerged: 0, decksAdded: 2 });
    await uploadEverything(deviceC, supabase, userId, true);
    const atraxas = await supabase.from('deck').select('id').ilike('name', 'atraxa');
    expect(atraxas.data?.map((row) => row.id).sort()).toEqual([a.deck, deck].sort());
    expect((await supabase.from('deck').select('id').eq('name', 'Brand new')).data).toHaveLength(1);
  });
});

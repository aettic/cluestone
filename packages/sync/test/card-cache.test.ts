import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { type PrintedCard } from '@cluestone/domain';
import { type SqlDatabase, fromPowerSync, getCards, migrate } from '@cluestone/db';
import { PowerSyncDatabase, Schema } from '@powersync/node';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { fillCardCache } from '../src';

let powersync: PowerSyncDatabase;
let db: SqlDatabase;
let file: string;
const at = '2026-12-14T00:00:00.000Z';

beforeEach(async () => {
  file = `cluestone-cards-test-${randomUUID()}.db`;
  powersync = new PowerSyncDatabase({ schema: new Schema({}), database: { dbFilename: file, dbLocation: tmpdir() } });
  db = fromPowerSync(powersync);
  await migrate(db);
  await db.runAsync("INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES ('me', 'self', 'You', ?, ?)", [at, at]);
  await db.runAsync("INSERT INTO deck (id, profile_id, name, created_at, updated_at) VALUES ('d', 'me', 'Deck', ?, ?)", [at, at]);
  await db.runAsync("INSERT INTO deck_revision (id, deck_id, number, created_at) VALUES ('r', 'd', 1, ?)", [at]);
  await db.runAsync("INSERT INTO deck_entry (id, revision_id, printing_id, quantity) VALUES ('e1', 'r', 'p1', 1), ('e2', 'r', 'p2', 1)", []);
});
afterEach(async () => {
  await powersync.close();
  for (const suffix of ['', '-wal', '-shm']) rmSync(`${tmpdir()}/${file}${suffix}`, { force: true });
});

const card = (id: string): PrintedCard => ({
  id,
  oracleId: `o-${id}`,
  name: `Card ${id}`,
  colors: [],
  colorIdentity: [],
  commanderLegality: 'legal',
  gameChanger: false,
  set: 'abc',
  setName: 'Set',
  collectorNumber: '1',
  language: 'en',
  finishes: ['nonfoil'],
  promoTypes: [],
  rarity: 'common',
  images: [{ small: `https://img/${id}-s`, normal: `https://img/${id}-n` }],
  artCrop: `https://img/${id}-a`,
});

describe('fillCardCache', () => {
  it('fetches and saves the cards decks use, telling the caller there is work', async () => {
    const asked: string[][] = [];
    let started = 0;
    const fake = {
      async collection(identifiers: { id: string }[]) {
        asked.push(identifiers.map((entry) => entry.id));
        return { cards: identifiers.map((entry) => card(entry.id)) };
      },
    };
    expect(await fillCardCache(db, fake, new Set(), () => started++)).toBe(2);
    expect(asked).toEqual([['p1', 'p2']]);
    expect(started).toBe(1);
    expect([...(await getCards(db, ['p1', 'p2'])).keys()].sort()).toEqual(['p1', 'p2']);
    // Nothing left to fetch: no request, and no "start".
    expect(await fillCardCache(db, fake, new Set(), () => started++)).toBe(0);
    expect(started).toBe(1);
  });

  it("doesn't ask again for a card Scryfall didn't know, but retries after a failure", async () => {
    const tried = new Set<string>();
    let calls = 0;
    const unknown = { async collection() { calls++; return { cards: [] }; } };
    await fillCardCache(db, unknown, tried);
    await fillCardCache(db, unknown, tried);
    expect(calls).toBe(1);

    const offline = { async collection(): Promise<{ cards: PrintedCard[] }> { throw new Error('offline'); } };
    const fresh = new Set<string>();
    await expect(fillCardCache(db, offline, fresh)).rejects.toThrow('offline');
    expect(fresh.size).toBe(0);
  });
});

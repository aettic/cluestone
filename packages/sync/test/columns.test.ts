/**
 * Keeps the app's list of synced columns (packages/db/src/sync-tables.ts) in step with the server's
 * tables. Needs the local database with the migrations applied and psql; skipped unless
 * SYNC_TEST_DATABASE_URL is set (CI sets it), e.g.
 *   SYNC_TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres npx vitest run
 */
import { execFileSync } from 'node:child_process';

import { booleanColumns, syncTables } from '@cluestone/db';
import { describe, expect, it } from 'vitest';

const url = process.env.SYNC_TEST_DATABASE_URL;

/** Columns only the server has: it fills them in, or they are for sharing (step 6e). */
const serverOnly: Record<string, string[]> = {
  profile: [],
  custom_card_status: ['owner_id'],
  custom_card_role: ['owner_id'],
  app_setting: ['owner_id'],
  deck: ['owner_id'],
  deck_revision: ['owner_id'],
  deck_entry: ['owner_id'],
  deck_maybeboard_category: ['owner_id'],
  deck_card_annotation: ['owner_id'],
  opponent_deck: ['owner_id'],
  game: ['created_by'],
  game_member: ['joined_at', 'left_at'],
  game_seat: [],
  game_snapshot: [],
};

function serverColumns(): Record<string, Record<string, string>> {
  const json = execFileSync(
    'psql',
    [
      url!,
      '--no-align',
      '--tuples-only',
      '--command',
      `select json_object_agg(table_name, columns) from (
         select table_name, json_object_agg(column_name, udt_name) as columns
         from information_schema.columns where table_schema = 'public' group by table_name
       ) as tables`,
    ],
    { encoding: 'utf8' },
  );
  return JSON.parse(json);
}

describe.skipIf(!url)('synced columns match the server', () => {
  const server = url ? serverColumns() : {};

  it.each(syncTables.map((table) => [table.name, table.columns] as const))('%s', (name, columns) => {
    const onServer = server[name];
    expect(onServer, `the server has no table ${name}`).toBeDefined();
    for (const column of columns) expect(Object.keys(onServer!), `${name}.${column}`).toContain(column);
    // Nothing on the server is left out by accident.
    const left = Object.keys(onServer!).filter((column) => !columns.includes(column) && !(serverOnly[name] ?? []).includes(column));
    expect(left, `${name} has server columns the app doesn't sync`).toEqual([]);
    // 0/1 on the device exactly where the server has a boolean.
    const booleans = Object.entries(onServer!).filter(([, type]) => type === 'bool').map(([column]) => column).sort();
    expect([...(booleanColumns[name] ?? [])].sort()).toEqual(booleans);
  });

  it('covers every table that syncs', () => {
    const tables = Object.keys(server).filter((name) => !['invite', 'deck_share'].includes(name));
    expect(syncTables.map((table) => table.name).sort()).toEqual(tables.sort());
  });
});

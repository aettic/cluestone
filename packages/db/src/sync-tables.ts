import type { SqlDatabase } from './migrate';

/**
 * The tables that sync with the account, in an order where a row's parents come first (so rows
 * can be uploaded one at a time without breaking a foreign key). Columns are the ones on the
 * device; the server has a few more (owner_id and the like) that it fills in itself.
 *
 * Not synced: the Scryfall card cache, card_role_list, sync_state, and game.live_state (the
 * in-progress game on this device).
 */
export interface SyncTable {
  name: string;
  /** Columns that sync, `id` first. */
  columns: readonly string[];
  /** Comes down from the account only: this device never changes it, so nothing is recorded or uploaded. */
  downloadOnly?: boolean;
}

export const syncTables: readonly SyncTable[] = [
  {
    name: 'profile',
    columns: ['id', 'owner_id', 'account_id', 'linked_account_id', 'kind', 'display_name', 'profile_icon', 'art', 'color', 'removed_at', 'created_at', 'updated_at'],
  },
  { name: 'custom_card_status', columns: ['id', 'profile_id', 'label', 'icon', 'color'] },
  { name: 'custom_card_role', columns: ['id', 'profile_id', 'label'] },
  { name: 'app_setting', columns: ['id', 'key', 'value'] },
  {
    name: 'deck',
    columns: ['id', 'profile_id', 'name', 'status', 'theorycrafted', 'bracket_level', 'artwork', 'tags', 'color_identity', 'overview', 'primer', 'created_at', 'updated_at'],
  },
  { name: 'deck_revision', columns: ['id', 'deck_id', 'number', 'note', 'created_at'] },
  { name: 'deck_entry', columns: ['id', 'revision_id', 'printing_id', 'quantity', 'finish', 'section', 'commander'] },
  { name: 'deck_maybeboard_category', columns: ['id', 'deck_id', 'name', 'position'] },
  { name: 'deck_card_annotation', columns: ['id', 'deck_id', 'oracle_id', 'statuses', 'added_roles', 'removed_roles', 'note', 'maybeboard_category_id'] },
  { name: 'opponent_deck', columns: ['id', 'guest_profile_id', 'name', 'commander', 'partner_commander', 'bracket_level', 'artwork', 'linked_deck_id', 'created_at', 'updated_at'] },
  {
    name: 'game',
    columns: ['id', 'played_on', 'started_at', 'ended_at', 'status', 'winner_seat', 'starting_life', 'sync_commander_damage', 'starting_seat', 'seat_count', 'created_at', 'updated_at'],
  },
  // This account's membership of each shared game (pending until approved). Changed only by the account's
  // approve and decline functions, never by the app.
  { name: 'game_member', columns: ['id', 'game_id', 'user_id', 'status'], downloadOnly: true },
  { name: 'game_seat', columns: ['id', 'game_id', 'seat', 'profile_id', 'deck_revision_id', 'opponent_deck_id', 'color', 'partner', 'journal'] },
  { name: 'game_snapshot', columns: ['id', 'game_id', 'turn', 'round', 'active_seat', 'life', 'commander_damage'] },
];

/** Columns that are 0/1 on the device and true/false on the server. */
export const booleanColumns: Readonly<Record<string, readonly string[]>> = {
  deck: ['theorycrafted'],
  deck_entry: ['commander'],
  game: ['sync_commander_damage'],
  game_seat: ['partner'],
};

/** The names of the tables, parents first. Deleting goes the other way. */
export const syncTableNames: readonly string[] = syncTables.map((table) => table.name);

/**
 * What PowerSync runs to store a row that came down from the account. It updates in place
 * rather than replacing, so a row's children are never deleted along the way and columns that
 * stay on this device (game.live_state) survive.
 *
 * The one translation: the account's own profile is kind 'account' on the server, and 'self'
 * on the device. Another account's profile (a friend at a shared game) is a plain 'guest' here, since
 * a device has only one "you".
 */
export function putStatement(table: SyncTable): { sql: string; params: ({ Column: string } | 'Id')[] } {
  const columns = table.columns;
  const kind = table.name === 'profile';
  const value = (column: string) =>
    kind && column === 'kind'
      ? `CASE ? WHEN 'account' THEN CASE WHEN ? = (SELECT value FROM sync_state WHERE key = 'sync_user') THEN 'self' ELSE 'guest' END ELSE ? END`
      : '?';
  const params = columns.flatMap((column) =>
    kind && column === 'kind' ? [{ Column: column }, { Column: 'account_id' }, { Column: column }] : [{ Column: column }],
  );
  const updates = columns.filter((column) => column !== 'id').map((column) => `${column} = excluded.${column}`);
  return {
    sql: `INSERT INTO ${table.name} (${columns.join(', ')}) VALUES (${columns.map(value).join(', ')}) ON CONFLICT (id) DO UPDATE SET ${updates.join(', ')}`,
    params,
  };
}

export function deleteStatement(table: SyncTable): { sql: string; params: 'Id'[] } {
  return { sql: `DELETE FROM ${table.name} WHERE id = ?`, params: ['Id'] };
}

/** The raw-table declarations for PowerSync's schema: `schema.withRawTables(rawTables())`. */
export function rawTables() {
  return Object.fromEntries(
    syncTables.map((table) => [
      table.name,
      {
        schema: { tableName: table.name, syncedColumns: [...table.columns] },
        put: putStatement(table),
        delete: deleteStatement(table),
      },
    ]),
  );
}

const writes = ['INSERT', 'UPDATE', 'DELETE'] as const;

// One setup at a time per database: the app can ask twice at nearly the same moment (the phone
// waking up while the sign-in token is renewed), and two runs interleaving their drops and
// creates made the second fail on a trigger the first had just made.
const settingUp = new WeakMap<SqlDatabase, Promise<void>>();

function oneAtATime(db: SqlDatabase, task: () => Promise<void>): Promise<void> {
  const previous = settingUp.get(db) ?? Promise.resolve();
  const run = previous.catch(() => {}).then(task);
  settingUp.set(db, run);
  return run;
}

/**
 * Starts recording every local change to the synced tables, for upload. Only done while sync is
 * on, so a device that never signs in queues nothing. `toJson` is PowerSync's
 * `(table) => Schema.rawTableToJson(table)`, passed in so this package needn't depend on PowerSync.
 * Safe to call again while recording: the triggers are replaced in one transaction.
 */
export function startRecordingChanges(db: SqlDatabase, toJson: (table: { name: string; schema: unknown }) => unknown): Promise<void> {
  return oneAtATime(db, () =>
    db.transaction(async (tx) => {
      await dropTriggers(tx);
      for (const table of syncTables.filter((candidate) => !candidate.downloadOnly)) {
        const declaration = JSON.stringify(toJson({ name: table.name, schema: { tableName: table.name, syncedColumns: [...table.columns] } }));
        for (const write of writes) {
          try {
            await tx.runAsync('SELECT powersync_create_raw_table_crud_trigger(?, ?, ?)', [declaration, triggerName(table, write), write]);
          } catch (error) {
            // Already there (made by another copy of the app's connection): that's the trigger we want.
            if (!/already exists/i.test(error instanceof Error ? error.message : String(error))) throw error;
          }
        }
      }
    }),
  );
}

/** Stops recording local changes (sign out). */
export function stopRecordingChanges(db: SqlDatabase): Promise<void> {
  return oneAtATime(db, () => dropTriggers(db));
}

async function dropTriggers(db: SqlDatabase): Promise<void> {
  for (const table of syncTables.filter((candidate) => !candidate.downloadOnly)) {
    for (const write of writes) await db.execAsync(`DROP TRIGGER IF EXISTS ${triggerName(table, write)}`);
  }
}

function triggerName(table: SyncTable, write: (typeof writes)[number]): string {
  return `sync_${table.name}_${write.toLowerCase()}`;
}

/**
 * Removes what other accounts shared with this one, when signing out: their friends and decks at
 * shared games, and the games themselves unless one of your own profiles sat at them. Your own data
 * is left alone. (The account still has all of it, and it comes back on the next sign-in.)
 */
export async function removeSharedData(db: SqlDatabase): Promise<void> {
  const account = `(SELECT value FROM sync_state WHERE key = 'sync_user')`;
  const mine = `(owner_id IS NULL OR owner_id = ${account})`;
  const foreignGames = `SELECT game.id FROM game
    WHERE EXISTS (SELECT 1 FROM game_seat WHERE game_seat.game_id = game.id)
      AND NOT EXISTS (SELECT 1 FROM game_seat JOIN profile ON profile.id = game_seat.profile_id
        WHERE game_seat.game_id = game.id AND (profile.owner_id IS NULL OR profile.owner_id = ${account}))`;
  await db.transaction(async (tx) => {
    const gone = (await tx.getAllAsync<{ id: string }>(foreignGames, [])).map((row) => row.id);
    for (const id of gone) {
      await tx.runAsync('DELETE FROM game_snapshot WHERE game_id = ?', [id]);
      await tx.runAsync('DELETE FROM game_seat WHERE game_id = ?', [id]);
      await tx.runAsync('DELETE FROM game WHERE id = ?', [id]);
    }
    await tx.runAsync('DELETE FROM game_member', []);
    // Seats of your own games that name someone else's friend entry or shortcut keep pointing at them,
    // so those profiles and shortcuts stay.
    await tx.runAsync(
      `DELETE FROM opponent_deck WHERE guest_profile_id IN (SELECT id FROM profile WHERE NOT ${mine})
         AND id NOT IN (SELECT opponent_deck_id FROM game_seat WHERE opponent_deck_id IS NOT NULL)`,
      [],
    );
    await tx.runAsync(
      `DELETE FROM profile WHERE NOT ${mine} AND id NOT IN (SELECT profile_id FROM game_seat)
         AND id NOT IN (SELECT guest_profile_id FROM opponent_deck)`,
      [],
    );
  });
}

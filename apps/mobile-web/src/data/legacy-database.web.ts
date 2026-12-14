import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { type SqlDatabase, migrate } from '@cluestone/db';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

/** The database file Cluestone used before it moved to PowerSync. */
const legacyFile = 'cluestone.db';

/** Whether expo-sqlite ever saved a database file in this browser. */
async function hasLegacyFiles(): Promise<boolean> {
  try {
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle('expo-sqlite');
    for await (const _entry of directory.values()) return true;
    return false;
  } catch {
    // No such folder, or no private file storage here: nothing was ever saved.
    return false;
  }
}

/** expo-sqlite's database in the db package's shape, so its migrations can run. */
function fromExpoSqlite(db: SQLiteDatabase): SqlDatabase {
  let depth = 0;
  const wrapper: SqlDatabase = {
    execAsync: (source) => db.execAsync(source),
    getFirstAsync: (source, params) => db.getFirstAsync(source, params),
    getAllAsync: (source, params) => db.getAllAsync(source, params),
    runAsync: (source, params) => db.runAsync(source, params),
    async transaction(task) {
      if (depth > 0) return task(wrapper);
      depth++;
      await db.execAsync('BEGIN');
      try {
        const result = await task(wrapper);
        await db.execAsync('COMMIT');
        return result;
      } catch (error) {
        await db.execAsync('ROLLBACK');
        throw error;
      } finally {
        depth--;
      }
    },
  };
  return wrapper;
}

/** Tables the app creates itself (not PowerSync's ps_ tables or SQLite's own). */
async function appTables(read: (sql: string) => Promise<{ name: string }[]>): Promise<string[]> {
  const rows = await read(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'ps!_%' ESCAPE '!' AND name NOT LIKE 'sqlite!_%' ESCAPE '!'",
  );
  return rows.map((row) => row.name);
}

/**
 * Copies everything from the older expo-sqlite database into PowerSync's, once.
 * Runs only while PowerSync's database is still empty (no profile yet), so it
 * happens on the first start after the update and never again. If it fails,
 * nothing is copied and it runs again on the next start. The older file is
 * never changed or deleted beyond its own migrations, so it stays as a backup.
 *
 * In practice this matters for the web app, where both databases live in the
 * same browser. A development build on the iPhone is a new app, so it starts
 * empty anyway.
 *
 * @returns how many rows were copied (0 when there was nothing to copy)
 */
export async function copyLegacyDatabase(powersync: AbstractPowerSyncDatabase): Promise<number> {
  // expo-sqlite keeps its files in the browser's private file storage. Look for
  // them first, so a browser that never had the older database (or can't use
  // that storage, like some Safari setups) never tries to open one.
  if (!(await hasLegacyFiles())) return 0;
  const legacy = await openDatabaseAsync(legacyFile);
  try {
    const version = (await legacy.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
    // Nothing was ever saved here (opening it made an empty file, which is harmless).
    if (version === 0) return 0;
    // Bring the older copy up to the same schema first, as the app would have.
    await migrate(fromExpoSqlite(legacy));

    const legacyTables = new Set(await appTables((sql) => legacy.getAllAsync(sql)));
    const tables = (await appTables((sql) => powersync.getAll(sql))).filter((table) => legacyTables.has(table));
    let copied = 0;
    await powersync.writeTransaction(async (tx) => {
      // Rows arrive table by table, so check foreign keys once at the end.
      await tx.execute('PRAGMA defer_foreign_keys = ON');
      for (const table of tables) {
        const targetColumns = new Set((await tx.getAll<{ name: string }>(`PRAGMA table_info(${table})`)).map((column) => column.name));
        const columns = (await legacy.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`))
          .map((column) => column.name)
          .filter((column) => targetColumns.has(column));
        const rows = await legacy.getAllAsync<Record<string, string | number | null>>(`SELECT ${columns.join(', ')} FROM ${table}`);
        if (rows.length === 0) continue;
        await tx.execute(`DELETE FROM ${table}`);
        await tx.executeBatch(
          `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
          rows.map((row) => columns.map((column) => row[column] ?? null)),
        );
        copied += rows.length;
      }
    });
    return copied;
  } finally {
    await legacy.closeAsync().catch(() => undefined);
  }
}

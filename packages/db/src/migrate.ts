import { type Migration, migrations as defaultMigrations } from './migrations';

/**
 * The few database calls Cluestone's db package needs. expo-sqlite's
 * SQLiteDatabase has exactly these, and tests wrap Node's built-in SQLite
 * in the same shape.
 */
export interface SqlDatabase {
  execAsync(source: string): Promise<void>;
  getFirstAsync<T>(source: string, params: SqlValue[]): Promise<T | null>;
  getAllAsync<T>(source: string, params: SqlValue[]): Promise<T[]>;
  runAsync(source: string, params: SqlValue[]): Promise<unknown>;
}

export type SqlValue = string | number | null;

export async function schemaVersion(db: SqlDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  return row?.user_version ?? 0;
}

/**
 * Brings the database up to the latest schema. Each migration runs in its own
 * transaction together with the version bump, so a failure leaves the database
 * at the last good version. Safe to call on every app start.
 *
 * @returns the schema version after migrating
 */
export async function migrate(db: SqlDatabase, migrations: readonly Migration[] = defaultMigrations): Promise<number> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  let version = await schemaVersion(db);
  const latest = migrations.at(-1)?.version ?? 0;
  if (version > latest) {
    throw new Error(`This database was created by a newer version of Cluestone (schema ${version}, this app knows ${latest}).`);
  }
  for (const migration of migrations) {
    if (migration.version <= version) continue;
    if (!Number.isSafeInteger(migration.version) || migration.version !== version + 1) {
      throw new Error(`Migrations must be numbered 1, 2, 3 …; expected ${version + 1}, found ${migration.version}.`);
    }
    await db.execAsync('BEGIN;');
    try {
      await db.execAsync(migration.sql);
      await db.execAsync(`PRAGMA user_version = ${migration.version};`);
      await db.execAsync('COMMIT;');
    } catch (error) {
      await db.execAsync('ROLLBACK;');
      throw error;
    }
    version = migration.version;
  }
  return version;
}

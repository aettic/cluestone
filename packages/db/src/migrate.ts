import { type Migration, migrations as defaultMigrations } from './migrations';

/**
 * The few database calls Cluestone's db package needs. The app passes in
 * PowerSync's database through `fromPowerSync`, and tests wrap Node's
 * built-in SQLite in the same shape.
 */
export interface SqlDatabase {
  /** Runs one or more statements, separated by semicolons. */
  execAsync(source: string): Promise<void>;
  getFirstAsync<T>(source: string, params: SqlValue[]): Promise<T | null>;
  getAllAsync<T>(source: string, params: SqlValue[]): Promise<T[]>;
  runAsync(source: string, params: SqlValue[]): Promise<unknown>;
  /**
   * Runs `task` in one transaction: everything it writes through `tx` is saved
   * together, or not at all if it throws. Inside, use `tx` for every call, never
   * the outer database (that would wait for the transaction to finish). Calling
   * `transaction` on `tx` just runs the task in the same transaction.
   */
  transaction<T>(task: (tx: SqlDatabase) => Promise<T>): Promise<T>;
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
    // Foreign keys can only be switched off outside a transaction.
    if (migration.withoutForeignKeys) await db.execAsync('PRAGMA foreign_keys = OFF;');
    try {
      await db.transaction(async (tx) => {
        if (migration.withoutForeignKeys) {
          // If the switch-off didn't reach this connection, dropping a table would delete its children.
          const setting = await tx.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys', []);
          if (setting?.foreign_keys !== 0) throw new Error(`Migration ${migration.version} needs foreign keys switched off, and they are on.`);
        }
        await tx.execAsync(migration.sql);
        if (migration.withoutForeignKeys) {
          const broken = await tx.getAllAsync('PRAGMA foreign_key_check', []);
          if (broken.length > 0) throw new Error(`Migration ${migration.version} left ${broken.length} broken foreign keys.`);
        }
        await tx.execAsync(`PRAGMA user_version = ${migration.version};`);
      });
    } finally {
      if (migration.withoutForeignKeys) await db.execAsync('PRAGMA foreign_keys = ON;');
    }
    version = migration.version;
  }
  return version;
}

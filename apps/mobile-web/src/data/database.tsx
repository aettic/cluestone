import { type ProfileRow, type SqlDatabase, ensureSelfProfile, fromPowerSync, migrate } from '@cluestone/db';
import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { randomUUID } from 'expo-crypto';
import { createContext, type ReactNode, use, useContext } from 'react';

import { copyLegacyDatabase } from './legacy-database';
import { openPowerSync } from './open-powersync';

export interface Database {
  /** The db package's calls, for screens and data helpers. */
  sql: SqlDatabase;
  /** PowerSync's own database, for sync (milestone 6). */
  powersync: AbstractPowerSyncDatabase;
}

/**
 * Opens the database once per app run: applies any new migrations, brings over
 * data from the older expo-sqlite database on first start, and makes sure
 * "your" profile exists.
 */
async function openDatabase(): Promise<Database> {
  const powersync = openPowerSync();
  await powersync.init();
  const sql = fromPowerSync(powersync);
  await migrate(sql);
  if (!(await sql.getFirstAsync('SELECT id FROM profile LIMIT 1', []))) {
    await copyLegacyDatabase(powersync);
  }
  await ensureSelfProfile(sql, randomUUID);
  return { sql, powersync };
}

let opening: Promise<Database> | undefined;

const DatabaseContext = createContext<Database | null>(null);

/** Waits for the database (inside a Suspense boundary) and shares it with every screen. */
export function DatabaseProvider({ children }: { children: ReactNode }) {
  opening ??= openDatabase();
  const database = use(opening);
  return <DatabaseContext value={database}>{children}</DatabaseContext>;
}

/** The database, for any component inside DatabaseProvider. */
export function useDatabase(): SqlDatabase {
  return useDatabaseConnection().sql;
}

export function useDatabaseConnection(): Database {
  const database = useContext(DatabaseContext);
  if (!database) throw new Error('useDatabase needs DatabaseProvider above it.');
  return database;
}

export async function readSelfProfile(db: SqlDatabase): Promise<ProfileRow | null> {
  return db.getFirstAsync<ProfileRow>("SELECT * FROM profile WHERE kind = 'self'", []);
}

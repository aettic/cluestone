import { type ProfileRow, ensureSelfProfile, migrate } from '@cluestone/db';
import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

export const databaseName = 'cluestone.db';

/**
 * Runs when the app opens the database: applies any new migrations and makes
 * sure "your" profile exists. expo-sqlite's database already has the calls
 * the db package needs, so it is passed straight in.
 */
export async function initDatabase(db: SQLiteDatabase): Promise<void> {
  await migrate(db);
  await ensureSelfProfile(db, randomUUID);
}

export async function readSelfProfile(db: SQLiteDatabase): Promise<ProfileRow | null> {
  return db.getFirstAsync<ProfileRow>("SELECT * FROM profile WHERE kind = 'self'", []);
}

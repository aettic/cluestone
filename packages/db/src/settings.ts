/** Settings kept on this device, one JSON value per key. */
import type { SqlDatabase } from './migrate';

/** A saved setting, or the fallback when it has not been set. */
export async function readSetting<T>(db: SqlDatabase, key: string, fallback: T): Promise<T> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_setting WHERE key = ?', [key]);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

export async function writeSetting(db: SqlDatabase, key: string, value: unknown): Promise<void> {
  await db.runAsync('INSERT INTO app_setting (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [
    key,
    JSON.stringify(value),
  ]);
}

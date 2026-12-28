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

/**
 * A new row id. iPhone and Android have no `crypto.randomUUID` (and often no `crypto` at all), so without a
 * fallback a setting could never be saved there. This uses it when it is there, then `getRandomValues`, then
 * plain random numbers, and builds a version 4 id.
 */
export function newRowId(): string {
  const c = (globalThis as { crypto?: Partial<Crypto> }).crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof c?.getRandomValues === 'function') c.getRandomValues(bytes);
  else for (let index = 0; index < 16; index++) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function writeSetting(db: SqlDatabase, key: string, value: unknown, newId: () => string = newRowId): Promise<void> {
  await db.runAsync('INSERT INTO app_setting (id, key, value) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [
    newId(),
    key,
    JSON.stringify(value),
  ]);
}

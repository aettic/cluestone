import * as SecureStore from 'expo-secure-store';

/**
 * Where the signed-in session is kept on iPhone and iPad: the device's secure
 * storage (the Keychain). Its values are limited to about 2 KB and a Supabase
 * session is larger, so each value is split into pieces. The browser keeps the
 * session in localStorage instead (session-storage.web.ts).
 */
const pieceSize = 1800;
// Keychain item names allow only these characters.
const safe = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, '_');

export const sessionStorage = {
  async getItem(key: string): Promise<string | null> {
    const count = await SecureStore.getItemAsync(`${safe(key)}.n`);
    if (count === null) return null;
    const pieces: string[] = [];
    for (let index = 0; index < Number(count); index++) {
      const piece = await SecureStore.getItemAsync(`${safe(key)}.${index}`);
      if (piece === null) return null; // a half-written session is treated as signed out
      pieces.push(piece);
    }
    return pieces.join('');
  },
  async setItem(key: string, value: string): Promise<void> {
    await sessionStorage.removeItem(key);
    const pieces = value.match(new RegExp(`[\\s\\S]{1,${pieceSize}}`, 'g')) ?? [''];
    for (const [index, piece] of pieces.entries()) await SecureStore.setItemAsync(`${safe(key)}.${index}`, piece);
    await SecureStore.setItemAsync(`${safe(key)}.n`, String(pieces.length));
  },
  async removeItem(key: string): Promise<void> {
    const count = await SecureStore.getItemAsync(`${safe(key)}.n`);
    await SecureStore.deleteItemAsync(`${safe(key)}.n`);
    for (let index = 0; index < Number(count ?? 0); index++) await SecureStore.deleteItemAsync(`${safe(key)}.${index}`);
  },
};

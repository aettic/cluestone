import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { migrate, readSetting, writeSetting } from '../src';
import { openTestDatabase } from './node-database';

let db: ReturnType<typeof openTestDatabase>;
beforeEach(async () => {
  db = openTestDatabase();
  await migrate(db);
});
afterEach(() => db.close());

describe('settings', () => {
  it('gives the fallback until a setting is saved, then the saved value', async () => {
    expect(await readSetting(db, 'showArchivedDecks', false)).toBe(false);
    await writeSetting(db, 'showArchivedDecks', true);
    expect(await readSetting(db, 'showArchivedDecks', false)).toBe(true);
    await writeSetting(db, 'showArchivedDecks', false);
    expect(await readSetting(db, 'showArchivedDecks', true)).toBe(false);
  });

  it('saves a setting where the device has no crypto.randomUUID, as on iPhone and Android', async () => {
    vi.stubGlobal('crypto', {});
    try {
      await writeSetting(db, 'seenTips', ['welcome']);
      expect(await readSetting(db, 'seenTips', [])).toEqual(['welcome']);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

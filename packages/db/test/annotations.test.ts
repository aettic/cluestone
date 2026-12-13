import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createDeck, ensureSelfProfile, listAnnotations, loadRoleLists, migrate, saveAnnotation, saveRoleLists } from '../src';
import { openTestDatabase } from './node-database';

let db: ReturnType<typeof openTestDatabase>;
let counter = 0;
const ids = { newId: () => `id-${++counter}`, now: () => new Date('2026-12-13T10:00:00Z') };

beforeEach(async () => {
  db = openTestDatabase();
  counter = 0;
  await migrate(db);
});
afterEach(() => db.close());

describe('card annotations', () => {
  it('saves statuses and role edits per deck and Oracle card', async () => {
    const profileId = (await ensureSelfProfile(db, ids.newId)).id;
    const deck = await createDeck(db, profileId, 'Moth-Eaten', ids);
    await saveAnnotation(db, deck.id, 'oracle-1', { statuses: ['owned', 'owned', ' proxy '] }, ids.newId);
    await saveAnnotation(db, deck.id, 'oracle-1', { addedRoles: ['Combo'], removedRoles: ['ramp'] }, ids.newId);
    expect((await listAnnotations(db, deck.id)).get('oracle-1')).toEqual({
      statuses: ['owned', 'proxy'],
      addedRoles: ['Combo'],
      removedRoles: ['ramp'],
    });
  });
});

describe('role lists', () => {
  it('round-trips the Tagger lists', async () => {
    expect(await loadRoleLists(db)).toBeUndefined();
    await saveRoleLists(db, { ramp: ['Sol Ring'], draw: ['Rhystic Study'] }, '2026-12-13T10:00:00Z');
    expect(await loadRoleLists(db)).toEqual({
      lists: { ramp: ['Sol Ring'], draw: ['Rhystic Study'] },
      updatedAt: '2026-12-13T10:00:00Z',
    });
  });
});

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  createDeck,
  deleteBuiltInStatus,
  deleteCustomStatus,
  listBuiltInStatusChanges,
  saveBuiltInStatus,
  ensureSelfProfile,
  listAnnotations,
  listCustomStatuses,
  migrate,
  saveAnnotation,
  saveCustomStatus,
} from '../src';
import { openTestDatabase } from './node-database';

let db: ReturnType<typeof openTestDatabase>;
let counter = 0;
const ids = { newId: () => `id-${++counter}`, now: () => new Date('2026-12-14T10:00:00Z') };

beforeEach(async () => {
  db = openTestDatabase();
  counter = 0;
  await migrate(db);
});
afterEach(() => db.close());

describe('custom card statuses', () => {
  it('saves, renames on cards, and deletes from cards', async () => {
    const profileId = (await ensureSelfProfile(db, ids.newId)).id;
    const deck = await createDeck(db, profileId, 'Moth-Eaten', ids);
    await saveAnnotation(db, deck.id, 'oracle-1', { statuses: ['owned', 'Foil'] }, ids.newId);

    await saveCustomStatus(db, profileId, { id: 's1', label: 'Foil', icon: 'sparkles', color: '#aa66cc' });
    expect(await listCustomStatuses(db, profileId)).toEqual([{ id: 's1', label: 'Foil', icon: 'sparkles', color: '#aa66cc' }]);

    await saveCustomStatus(db, profileId, { id: 's1', label: 'Shiny', icon: 'gem', color: '#aa66cc' });
    expect((await listAnnotations(db, deck.id)).get('oracle-1')?.statuses).toEqual(['owned', 'Shiny']);

    await expect(saveCustomStatus(db, profileId, { id: 's2', label: 'shiny', icon: null, color: null })).rejects.toThrow();

    await saveAnnotation(db, deck.id, 'oracle-2', { statuses: ['Imported label'] }, ids.newId);
    await saveCustomStatus(db, profileId, { id: 's3', label: 'Wishlist', icon: 'gift', color: null }, 'Imported label');
    expect((await listAnnotations(db, deck.id)).get('oracle-2')?.statuses).toEqual(['Wishlist']);

    await deleteCustomStatus(db, 's1', 'Shiny');
    expect((await listCustomStatuses(db, profileId)).map((status) => status.label)).toEqual(['Wishlist']);
    expect((await listAnnotations(db, deck.id)).get('oracle-1')?.statuses).toEqual(['owned']);
  });
});

describe('default card statuses', () => {
  it('keeps changes, rejects clashing names, and deletes from cards', async () => {
    const profileId = (await ensureSelfProfile(db, ids.newId)).id;
    const deck = await createDeck(db, profileId, 'Moth-Eaten', ids);
    await saveAnnotation(db, deck.id, 'oracle-1', { statuses: ['owned', 'proxy'] }, ids.newId);
    expect(await listBuiltInStatusChanges(db)).toEqual({});
    await saveBuiltInStatus(db, profileId, 'owned', { label: 'In binder', color: '#112233', icon: 'book' });
    expect((await listBuiltInStatusChanges(db)).owned).toEqual({ label: 'In binder', color: '#112233', icon: 'book' });
    await expect(saveBuiltInStatus(db, profileId, 'proxy', { label: 'in binder', color: '#000000', icon: 'copy' })).rejects.toThrow();
    await deleteBuiltInStatus(db, 'proxy');
    expect((await listBuiltInStatusChanges(db)).proxy).toEqual({ deleted: true });
    expect((await listAnnotations(db, deck.id)).get('oracle-1')?.statuses).toEqual(['owned']);
  });
});

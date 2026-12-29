import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  createDeck,
  deleteBuiltInRole,
  deleteCustomRole,
  ensureSelfProfile,
  listAnnotations,
  loadRoleSettings,
  migrate,
  saveAnnotation,
  saveBuiltInRole,
  saveCustomRole,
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

describe('card roles', () => {
  it('renames a custom role on every card and deletes it', async () => {
    const profileId = (await ensureSelfProfile(db, ids.newId)).id;
    const deck = await createDeck(db, profileId, 'Moth-Eaten', ids);
    await saveAnnotation(db, deck.id, 'oracle-1', { addedRoles: ['Win con', 'Ramp'] }, ids.newId);
    await saveCustomRole(db, profileId, { id: 'r1', label: 'Win con' }, 'Win con');
    await saveCustomRole(db, profileId, { id: 'r1', label: 'Finisher' }, 'Win con');
    expect((await listAnnotations(db, deck.id)).get('oracle-1')?.addedRoles).toEqual(['Finisher', 'Ramp']);
    expect((await loadRoleSettings(db, profileId)).custom).toEqual(['Finisher']);
    await deleteCustomRole(db, 'r1', 'Finisher');
    expect((await listAnnotations(db, deck.id)).get('oracle-1')?.addedRoles).toEqual(['Ramp']);
  });

  it('renames and deletes a default role, and rejects clashes', async () => {
    const profileId = (await ensureSelfProfile(db, ids.newId)).id;
    await saveBuiltInRole(db, profileId, 'ramp', 'Mana');
    expect((await loadRoleSettings(db, profileId)).changes.ramp).toEqual({ label: 'Mana' });
    await expect(saveBuiltInRole(db, profileId, 'draw', 'mana')).rejects.toThrow('already a role');
    await expect(saveCustomRole(db, profileId, { id: 'r2', label: 'Removal' })).rejects.toThrow('already a role');
    await deleteBuiltInRole(db, 'ramp');
    expect((await loadRoleSettings(db, profileId)).changes.ramp).toEqual({ deleted: true });
  });
});

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  addScryfallTagRole,
  removeScryfallTagRole,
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

describe('scryfall tag roles', () => {
  it('adds, renames and removes a tag role', async () => {
    const profileId = (await ensureSelfProfile(db, ids.newId)).id;
    await addScryfallTagRole(db, profileId, { slug: 'mana-rock', label: 'Mana rock', tagId: 'abc' });
    await expect(addScryfallTagRole(db, profileId, { slug: 'mana-rock', label: 'Mana rock' })).rejects.toThrow('already');
    await expect(addScryfallTagRole(db, profileId, { slug: 'ramp', label: 'Ramp' })).rejects.toThrow('already');
    await saveBuiltInRole(db, profileId, 'otag:abc', 'Rocks');
    const settings = await loadRoleSettings(db, profileId);
    expect(settings.tags).toEqual([{ id: 'otag:abc', slug: 'mana-rock', label: 'Mana rock' }]);
    expect(settings.changes['otag:abc']).toEqual({ label: 'Rocks' });
    await removeScryfallTagRole(db, 'otag:abc');
    expect((await loadRoleSettings(db, profileId)).tags).toEqual([]);
  });
});

describe('deleted default roles', () => {
  it('come back when created by name or added as a Scryfall tag', async () => {
    const profileId = (await ensureSelfProfile(db, ids.newId)).id;
    await deleteBuiltInRole(db, 'ramp');
    await saveCustomRole(db, profileId, { id: 'r1', label: 'ramp' });
    let settings = await loadRoleSettings(db, profileId);
    expect(settings.changes.ramp).toEqual({ label: 'ramp' });
    expect(settings.custom).toEqual([]);
    await deleteBuiltInRole(db, 'draw');
    await addScryfallTagRole(db, profileId, { slug: 'draw', label: 'Draw', tagId: 'xyz' });
    settings = await loadRoleSettings(db, profileId);
    expect(settings.changes.draw).toEqual({});
    expect(settings.tags).toEqual([]);
    await expect(addScryfallTagRole(db, profileId, { slug: 'draw', label: 'Draw' })).rejects.toThrow('already');
  });
});

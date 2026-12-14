import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  addMaybeboardCategory,
  createDeck,
  deleteDeck,
  deleteMaybeboardCategory,
  ensureSelfProfile,
  listAnnotations,
  listMaybeboardAssignments,
  listMaybeboardCategories,
  migrate,
  moveToMaybeboardCategory,
  renameMaybeboardCategory,
  saveAnnotation,
} from '../src';
import { openTestDatabase } from './node-database';

let db: ReturnType<typeof openTestDatabase>;
let counter = 0;
const ids = { newId: () => `id-${++counter}`, now: () => new Date('2026-12-14T10:00:00Z') };
let deckId: string;

beforeEach(async () => {
  db = openTestDatabase();
  counter = 0;
  await migrate(db);
  const profile = await ensureSelfProfile(db, ids.newId);
  deckId = (await createDeck(db, profile.id, 'Maybe', ids)).id;
});
afterEach(() => db.close());

describe('maybeboard categories', () => {
  it('adds categories in order, tidying names and not doubling them', async () => {
    const storm = await addMaybeboardCategory(db, deckId, '  Storm  ', ids.newId);
    await addMaybeboardCategory(db, deckId, 'Win   conditions', ids.newId);
    expect((await addMaybeboardCategory(db, deckId, 'storm', ids.newId)).id).toBe(storm.id);
    expect((await listMaybeboardCategories(db, deckId)).map((category) => category.name)).toEqual(['Storm', 'Win conditions']);
    await expect(addMaybeboardCategory(db, deckId, '   ', ids.newId)).rejects.toThrow();
  });

  it('moves cards between categories and keeps their labels', async () => {
    const storm = await addMaybeboardCategory(db, deckId, 'Storm', ids.newId);
    await saveAnnotation(db, deckId, 'oracle-a', { statuses: ['owned'] }, ids.newId);
    await moveToMaybeboardCategory(db, deckId, ['oracle-a', 'oracle-b'], storm.id, ids.newId);
    expect(Object.fromEntries(await listMaybeboardAssignments(db, deckId))).toEqual({ 'oracle-a': storm.id, 'oracle-b': storm.id });
    expect((await listAnnotations(db, deckId)).get('oracle-a')?.statuses).toEqual(['owned']);

    // Changing labels later leaves the category alone.
    await saveAnnotation(db, deckId, 'oracle-b', { statuses: ['proxy'] }, ids.newId);
    expect((await listMaybeboardAssignments(db, deckId)).get('oracle-b')).toBe(storm.id);

    await moveToMaybeboardCategory(db, deckId, ['oracle-a'], null, ids.newId);
    expect([...(await listMaybeboardAssignments(db, deckId)).keys()]).toEqual(['oracle-b']);
  });

  it('renames, refusing a name already used', async () => {
    const storm = await addMaybeboardCategory(db, deckId, 'Storm', ids.newId);
    await addMaybeboardCategory(db, deckId, 'Madness', ids.newId);
    await renameMaybeboardCategory(db, deckId, storm.id, 'Spells');
    await expect(renameMaybeboardCategory(db, deckId, storm.id, 'madness')).rejects.toThrow(/already/);
    expect((await listMaybeboardCategories(db, deckId)).map((category) => category.name)).toEqual(['Spells', 'Madness']);
  });

  it('deleting a category leaves its cards uncategorized', async () => {
    const storm = await addMaybeboardCategory(db, deckId, 'Storm', ids.newId);
    await moveToMaybeboardCategory(db, deckId, ['oracle-a'], storm.id, ids.newId);
    await deleteMaybeboardCategory(db, deckId, storm.id);
    expect(await listMaybeboardCategories(db, deckId)).toEqual([]);
    expect((await listMaybeboardAssignments(db, deckId)).size).toBe(0);
  });

  it('goes with the deck', async () => {
    await addMaybeboardCategory(db, deckId, 'Storm', ids.newId);
    await deleteDeck(db, deckId);
    expect(await db.getAllAsync('SELECT * FROM deck_maybeboard_category', [])).toEqual([]);
  });
});

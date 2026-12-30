import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { addDeckRole, deleteCustomRole, loadRoleScope, migrate, moveRoleScope, saveCustomRole, ensureSelfProfile, setRoleUniversal } from '../src';
import { openTestDatabase } from './node-database';

let db: ReturnType<typeof openTestDatabase>;
beforeEach(async () => {
  db = openTestDatabase();
  await migrate(db);
});
afterEach(() => db.close());

describe('role scope', () => {
  it('starts with the six defaults for all decks', async () => {
    const scope = await loadRoleScope(db);
    expect(scope.universal).toEqual(['ramp', 'draw', 'removal', 'board-wipe', 'recursion', 'protection']);
    expect(scope.decks).toEqual({});
  });

  it('turns all decks on and off, and adds roles to a deck', async () => {
    await setRoleUniversal(db, 'custom:stax', true);
    await setRoleUniversal(db, 'ramp', false);
    await addDeckRole(db, 'deck-1', 'custom:finisher');
    await addDeckRole(db, 'deck-1', 'custom:finisher');
    const scope = await loadRoleScope(db);
    expect(scope.universal).toContain('custom:stax');
    expect(scope.universal).not.toContain('ramp');
    expect(scope.decks).toEqual({ 'deck-1': ['custom:finisher'] });
  });

  it('follows a renamed custom role and forgets a deleted one', async () => {
    let n = 0;
    const profileId = (await ensureSelfProfile(db, () => `id-${++n}`)).id;
    await saveCustomRole(db, profileId, { id: 'r1', label: 'Win con' });
    await setRoleUniversal(db, 'custom:win con', true);
    await addDeckRole(db, 'deck-1', 'custom:win con');
    await saveCustomRole(db, profileId, { id: 'r1', label: 'Finisher' }, 'Win con');
    let scope = await loadRoleScope(db);
    expect(scope.universal).toContain('custom:finisher');
    expect(scope.decks['deck-1']).toEqual(['custom:finisher']);
    await deleteCustomRole(db, 'r1', 'Finisher');
    scope = await loadRoleScope(db);
    expect(scope.universal).not.toContain('custom:finisher');
    expect(scope.decks['deck-1']).toEqual([]);
  });

  it('moveRoleScope does nothing when the id is unchanged', async () => {
    await moveRoleScope(db, 'ramp', 'ramp');
    expect((await loadRoleScope(db)).universal).toContain('ramp');
  });
});

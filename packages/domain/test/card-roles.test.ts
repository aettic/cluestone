import { describe, expect, it } from 'vitest';

import { CardRoleIndex, editCardRoles, roleCounts, roleDefinitions, roleId, rolesForCard, rolesUsedIn } from '../src';
import { card } from './helpers';

const index = new CardRoleIndex({
  ramp: ['Sol Ring', 'Cultivate'],
  draw: ['Rhystic Study'],
  removal: ['Swords to Plowshares'],
  'board-wipe': ['Wrath of God'],
  recursion: [],
  protection: ['Swords to Plowshares'],
});

describe('CardRoleIndex', () => {
  it('looks up roles by name, ignoring case and spaces', () => {
    expect(index.rolesFor('  sol ring ')).toEqual(['ramp']);
    expect(index.rolesFor('Swords to Plowshares')).toEqual(['removal', 'protection']);
    expect(index.rolesFor('Unknown')).toEqual([]);
  });
});

describe('roleId', () => {
  it('maps labels to built-in roles and everything else to custom ids', () => {
    expect(roleId('Board wipes')).toBe('board-wipe');
    expect(roleId('board-wipe')).toBe('board-wipe');
    expect(roleId('RAMP')).toBe('ramp');
    expect(roleId('Win  Con')).toBe('custom:win con');
  });
});

describe('rolesForCard and roleCounts', () => {
  it('applies removed and added roles', () => {
    const swords = card({ name: 'Swords to Plowshares' }, { removedRoles: ['protection'], addedRoles: ['Spot removal'] });
    expect([...rolesForCard(swords, index)]).toEqual(['removal', 'custom:spot removal']);
  });

  it('sums quantities and lets a card count toward several roles', () => {
    const counts = roleCounts(
      [
        card({ name: 'Sol Ring' }, { quantity: 2 }),
        card({ name: 'Swords to Plowshares' }),
        card({ name: 'Cultivate' }, { section: 'maybeboard' }),
      ],
      index,
    );
    expect(Object.fromEntries(counts)).toEqual({ ramp: 2, removal: 1, protection: 1 });
  });

  it('lists default roles first, then custom labels', () => {
    const labels = roleDefinitions([{ addedRoles: ['Win con', 'Ramp'] }, { addedRoles: ['win con'] }]);
    expect([...labels.entries()].slice(-1)).toEqual([['custom:win con', 'Win con']]);
    expect(labels.size).toBe(7);
  });
});

describe('editCardRoles', () => {
  it('records removed defaults and added custom roles', () => {
    expect(editCardRoles(['Ramp', 'Fixing'], ['ramp', 'draw'], {})).toEqual({
      addedRoles: ['Fixing'],
      removedRoles: ['draw'],
    });
  });

  it('restores a default role the player picks again', () => {
    expect(editCardRoles(['Ramp', 'Draw'], ['ramp', 'draw'], { removedRoles: ['draw'] })).toEqual({
      addedRoles: [],
      removedRoles: [],
    });
  });
});

describe('role settings', () => {
  it('applies renamed, deleted and saved custom roles', () => {
    const labels = roleDefinitions([{ addedRoles: ['Ramp'] }], {
      changes: { ramp: { label: 'Mana' }, draw: { deleted: true } },
      custom: ['Finisher'],
    });
    expect(labels.get('ramp')).toBe('Mana');
    expect(labels.has('draw')).toBe(false);
    expect(labels.get('custom:finisher')).toBe('Finisher');
  });
});

describe('scryfall tag roles', () => {
  it('lists added tags and indexes any role id', () => {
    const labels = roleDefinitions([], { tags: [{ id: 'otag:abc', label: 'Mana rock', slug: 'mana-rock' }], changes: { 'otag:abc': { label: 'Rocks' } } });
    expect(labels.get('otag:abc')).toBe('Rocks');
    const index = new CardRoleIndex({ 'otag:abc': ['Sol Ring'] });
    expect(index.rolesFor('sol ring')).toEqual(['otag:abc']);
  });
});

describe('rolesUsedIn', () => {
  it('lists roles cards have by hand, added or removed', () => {
    const used = rolesUsedIn([{ addedRoles: ['Win con'], removedRoles: ['ramp'] }, { addedRoles: ['Ramp'] }, {}]);
    expect([...used].sort()).toEqual(['custom:win con', 'ramp']);
  });
});

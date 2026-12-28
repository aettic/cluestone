import { describe, expect, it } from 'vitest';

import { isRefusal, toServerRow } from '../src';

const user = '11111111-2222-4333-8444-555555555555';

describe('toServerRow', () => {
  it('turns 0 and 1 into false and true, only in boolean columns', () => {
    expect(toServerRow('game_seat', { id: 'a', partner: 1, seat: 1 }, user)).toEqual({ id: 'a', partner: true, seat: 1 });
    expect(toServerRow('deck', { theorycrafted: 0, tags: '[]' }, user)).toEqual({ theorycrafted: false, tags: '[]' });
    expect(toServerRow('deck', { theorycrafted: null }, user)).toEqual({ theorycrafted: null });
  });

  it("sends your own profile as the account's", () => {
    expect(toServerRow('profile', { kind: 'self', account_id: null, display_name: 'Me' }, user)).toEqual({ kind: 'account', account_id: user, display_name: 'Me' });
    expect(toServerRow('profile', { kind: 'guest', account_id: null }, user)).toEqual({ kind: 'guest' });
  });

  it("never sends the columns only the account sets", () => {
    expect(toServerRow('profile', { kind: 'guest', owner_id: null, linked_account_id: 'x', display_name: 'Sam' }, user)).toEqual({ kind: 'guest', display_name: 'Sam' });
  });

  it("leaves a partial profile change alone, and doesn't send an empty account id", () => {
    expect(toServerRow('profile', { display_name: 'Taylor' }, user)).toEqual({ display_name: 'Taylor' });
    expect(toServerRow('profile', { account_id: null, display_name: 'Taylor' }, user)).toEqual({ display_name: 'Taylor' });
  });
});

describe('isRefusal', () => {
  it('is true for rule, data and missing-parent errors, false for network trouble', () => {
    for (const code of ['42501', '23503', '23514', '22P02', 'PGRST301']) expect(isRefusal({ code })).toBe(true);
    for (const code of ['', '08006', '57014', 'PGRST204', undefined]) expect(isRefusal({ code })).toBe(false);
    expect(isRefusal(null)).toBe(false);
  });
});

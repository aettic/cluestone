import { describe, expect, it } from 'vitest';

import { diffRevisions } from '../src/revision-diff';

const card = (key: string, quantity = 1) => ({ key, name: key.toUpperCase(), quantity });

describe('diffRevisions', () => {
  it('finds added, removed and changed cards', () => {
    const diff = diffRevisions([card('a'), card('b'), card('land', 30)], [card('b'), card('c'), card('land', 32)]);
    expect(diff.added.map((entry) => entry.key)).toEqual(['c']);
    expect(diff.removed.map((entry) => entry.key)).toEqual(['a']);
    expect(diff.changed).toEqual([{ key: 'land', name: 'LAND', from: 30, to: 32 }]);
    expect(diff.unchanged).toBe(1);
  });

  it('counts copies of one card across rows together', () => {
    const diff = diffRevisions([card('a', 2)], [card('a'), card('a')]);
    expect(diff.changed).toEqual([]);
    expect(diff.unchanged).toBe(1);
  });
});

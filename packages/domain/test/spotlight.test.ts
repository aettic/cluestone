import { describe, expect, it } from 'vitest';

import { isSpotlightCard, pickSpotlight } from '../src/spotlight';

describe('Card spotlight', () => {
  it('leaves out basic lands and staples', () => {
    expect(isSpotlightCard({ name: 'Forest', typeLine: 'Basic Land — Forest' })).toBe(false);
    expect(isSpotlightCard({ name: 'Snow-Covered Island', typeLine: 'Basic Snow Land — Island' })).toBe(false);
    expect(isSpotlightCard({ name: 'Wastes' })).toBe(false);
    for (const name of ['Sol Ring', 'Arcane Signet', 'Path of Ancestry', 'Exotic Orchard']) expect(isSpotlightCard({ name })).toBe(false);
    expect(isSpotlightCard({ name: 'Laboratory Maniac', typeLine: 'Creature — Human Wizard' })).toBe(true);
    expect(isSpotlightCard({ name: 'Command Tower', typeLine: 'Land' })).toBe(true);
  });

  it('picks a different card than last time when it can', () => {
    expect(pickSpotlight(0, undefined)).toBe(-1);
    expect(pickSpotlight(1, 0)).toBe(0);
    expect(pickSpotlight(3, 0, () => 0)).toBe(1);
    expect(pickSpotlight(3, 2, () => 0.99)).toBe(1);
    expect(pickSpotlight(3, undefined, () => 0.99)).toBe(2);
  });
});

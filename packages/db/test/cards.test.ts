import type { PrintedCard } from '@cluestone/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { getCards, migrate, saveCards } from '../src';
import { openTestDatabase } from './node-database';

let db: ReturnType<typeof openTestDatabase>;
beforeEach(async () => {
  db = openTestDatabase();
  await migrate(db);
});
afterEach(() => db.close());

const solRing: PrintedCard = {
  id: 'p1',
  oracleId: 'o1',
  name: 'Sol Ring',
  typeLine: 'Artifact',
  manaCost: '{1}',
  manaValue: 1,
  oracleText: '{T}: Add {C}{C}.',
  colors: [],
  colorIdentity: [],
  commanderLegality: 'legal',
  gameChanger: true,
  set: 'c21',
  setName: 'Commander 2021',
  collectorNumber: '263',
  language: 'en',
  finishes: ['nonfoil'],
  promoTypes: [],
  artist: 'Mike Bierek',
  images: [{ small: 's', normal: 'n' }],
  artCrop: 'a',
};

describe('card cache', () => {
  it('saves and reads back cards, and updates them', async () => {
    await saveCards(db, [solRing]);
    expect((await getCards(db, ['p1', 'missing'])).get('p1')).toEqual(solRing);
    await saveCards(db, [{ ...solRing, setName: 'Updated' }, { ...solRing, id: 'p2', set: 'cmm', collectorNumber: '1' }]);
    const cards = await getCards(db, ['p1', 'p2']);
    expect(cards.get('p1')?.setName).toBe('Updated');
    expect(cards.get('p2')?.oracleId).toBe('o1');
  });
});

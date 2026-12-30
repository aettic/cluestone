import type { PrintedCard } from '@cluestone/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { getCards, migrate, missingPrintingIds, saveCards } from '../src';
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
  rarity: 'uncommon',
  artist: 'Mike Bierek',
  images: [{ small: 's', normal: 'n' }],
  artCrop: 'a',
};

describe('card cache', () => {
  it('saves and reads back cards, and updates them', async () => {
    const now = new Date('2026-12-30T00:00:00Z');
    await saveCards(db, [solRing], now);
    expect((await getCards(db, ['p1', 'missing'])).get('p1')).toEqual({ ...solRing, pricesAt: now.toISOString() });
    await saveCards(db, [{ ...solRing, setName: 'Updated' }, { ...solRing, id: 'p2', set: 'cmm', collectorNumber: '1' }]);
    const cards = await getCards(db, ['p1', 'p2']);
    expect(cards.get('p1')?.setName).toBe('Updated');
    expect(cards.get('p2')?.oracleId).toBe('o1');
  });
});

describe('card prices', () => {
  it('keeps prices and asks for them again after a day', async () => {
    const fetched = new Date('2026-12-30T00:00:00Z');
    await saveCards(db, [{ ...solRing, prices: { usd: 1.5, eurFoil: 3 } }], fetched);
    const card = (await getCards(db, ['p1'])).get('p1');
    expect(card?.prices).toEqual({ usd: 1.5, eurFoil: 3 });
    expect(card?.pricesAt).toBe(fetched.toISOString());
    const at = fetched.toISOString();
    await db.runAsync("INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES ('me', 'self', 'You', ?, ?)", [at, at]);
    await db.runAsync("INSERT INTO deck (id, profile_id, name, created_at, updated_at) VALUES ('d', 'me', 'Deck', ?, ?)", [at, at]);
    await db.runAsync("INSERT INTO deck_revision (id, deck_id, number, created_at) VALUES ('r', 'd', 1, ?)", [at]);
    await db.runAsync("INSERT INTO deck_entry (id, revision_id, printing_id, quantity) VALUES ('e1', 'r', 'p1', 1)", []);
    expect(await missingPrintingIds(db, new Date('2026-12-30T12:00:00Z'))).toEqual([]);
    expect(await missingPrintingIds(db, new Date('2026-12-31T12:00:00Z'))).toEqual(['p1']);
  });
});

describe('back-face artwork', () => {
  it('reads a back artwork id as the same printing with its back art', async () => {
    const dfc = { ...solRing, images: [{ small: 's', normal: 'https://x/normal/front/a.jpg' }, { small: 's2', normal: 'https://x/normal/back/a.jpg' }] };
    await saveCards(db, [dfc]);
    const cards = await getCards(db, ['p1:back']);
    expect(cards.get('p1:back')?.artCrop).toBe('https://x/art_crop/back/a.jpg');
    expect(cards.get('p1:back')?.id).toBe('p1:back');
  });
});

describe('missingPrintingIds', () => {
  it('lists printings used by decks and shortcuts that are not cached yet', async () => {
    const at = '2026-12-14T00:00:00.000Z';
    await db.runAsync("INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES ('me', 'self', 'You', ?, ?)", [at, at]);
    await db.runAsync("INSERT INTO deck (id, profile_id, name, artwork, created_at, updated_at) VALUES ('d', 'me', 'Deck', 'art1', ?, ?)", [at, at]);
    await db.runAsync("INSERT INTO deck_revision (id, deck_id, number, created_at) VALUES ('r', 'd', 1, ?)", [at]);
    await db.runAsync("INSERT INTO deck_entry (id, revision_id, printing_id, quantity) VALUES ('e1', 'r', 'p1', 1), ('e2', 'r', 'p2', 1)", []);
    await db.runAsync("INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES ('f', 'guest', 'Friend', ?, ?)", [at, at]);
    await db.runAsync("INSERT INTO opponent_deck (id, guest_profile_id, name, commander, artwork, created_at, updated_at) VALUES ('o', 'f', 'Theirs', 'c1', NULL, ?, ?)", [at, at]);
    await saveCards(db, [solRing]);
    expect(await missingPrintingIds(db)).toEqual(['art1', 'c1', 'p2']);
  });

  it('asks again for a printing cached before rarity was kept', async () => {
    const at = '2026-12-14T00:00:00.000Z';
    await db.runAsync("INSERT INTO profile (id, kind, display_name, created_at, updated_at) VALUES ('me', 'self', 'You', ?, ?)", [at, at]);
    await db.runAsync("INSERT INTO deck (id, profile_id, name, created_at, updated_at) VALUES ('d', 'me', 'Deck', ?, ?)", [at, at]);
    await db.runAsync("INSERT INTO deck_revision (id, deck_id, number, created_at) VALUES ('r', 'd', 1, ?)", [at]);
    await db.runAsync("INSERT INTO deck_entry (id, revision_id, printing_id, quantity) VALUES ('e1', 'r', 'p1', 1)", []);
    await saveCards(db, [{ ...solRing, rarity: undefined }]);
    expect(await missingPrintingIds(db)).toEqual(['p1']);
    await saveCards(db, [solRing]);
    expect(await missingPrintingIds(db)).toEqual([]);
  });
});

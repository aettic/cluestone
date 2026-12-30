import { describe, expect, it } from 'vitest';

import { type Fetch, Scryfall, type ScryfallCard, toPrintedCard } from '../src';

const valgavoth: ScryfallCard = {
  id: '8d7c1f6c-af45-4449-8cf8-e13830b3df8a',
  oracle_id: 'oracle-valgavoth',
  name: 'Valgavoth, Harrower of Souls',
  type_line: 'Legendary Creature — Elder Demon',
  mana_cost: '{2}{B}{R}',
  cmc: 4,
  oracle_text: 'Flying',
  power: '4',
  toughness: '4',
  colors: ['B', 'R'],
  color_identity: ['B', 'R'],
  legalities: { commander: 'legal' },
  set: 'dsc',
  set_name: 'Duskmourn Commander',
  collector_number: '6',
  lang: 'en',
  finishes: ['nonfoil', 'foil', 'glossy'],
  artist: 'Someone',
  image_uris: { small: 's.jpg', normal: 'n.jpg', art_crop: 'a.jpg' },
};

function respond(status: number, body: unknown, headers: Record<string, string> = {}) {
  return { status, json: async () => body, headers: { get: (name: string) => headers[name] ?? null } };
}

describe('toPrintedCard', () => {
  it('maps a single-faced card', () => {
    expect(toPrintedCard(valgavoth)).toMatchObject({
      id: valgavoth.id,
      oracleId: 'oracle-valgavoth',
      manaValue: 4,
      colorIdentity: ['B', 'R'],
      commanderLegality: 'legal',
      gameChanger: false,
      finishes: ['nonfoil', 'foil'],
      images: [{ small: 's.jpg', normal: 'n.jpg' }],
      artCrop: 'a.jpg',
      oracleText: 'Valgavoth, Harrower of Souls {2}{B}{R}\nLegendary Creature — Elder Demon\nFlying\n4/4',
    });
  });

  it('keeps Scryfall prices as numbers', () => {
    expect(toPrintedCard({ ...valgavoth, prices: { usd: '2.10', usd_foil: null, eur: '1.90' } }).prices).toEqual({ usd: 2.1, eur: 1.9 });
    expect(toPrintedCard(valgavoth).prices).toBeUndefined();
  });

  it('keeps both faces of a double-faced card', () => {
    const card = toPrintedCard({
      ...valgavoth,
      image_uris: undefined,
      mana_cost: undefined,
      type_line: 'Creature — Human // Creature — Werewolf',
      card_faces: [
        { name: 'Front', mana_cost: '{1}{G}', type_line: 'Creature — Human', image_uris: { small: 'f.jpg', normal: 'F.jpg' } },
        { name: 'Back', type_line: 'Creature — Werewolf', image_uris: { small: 'b.jpg', normal: 'B.jpg' } },
      ],
    });
    expect(card.manaCost).toBe('{1}{G}');
    expect(card.images).toEqual([
      { small: 'f.jpg', normal: 'F.jpg' },
      { small: 'b.jpg', normal: 'B.jpg' },
    ]);
    expect(card.oracleText).toContain('\n\nBack\n');
  });
});

describe('Scryfall', () => {
  it('searches paper cards and pages through results', async () => {
    const urls: string[] = [];
    const fetch: Fetch = async (url) => {
      urls.push(url);
      return respond(200, urls.length === 1 ? { data: [valgavoth], has_more: true, next_page: 'https://api.scryfall.com/next', total_cards: 2 } : { data: [valgavoth] });
    };
    const page = await new Scryfall(fetch, {}, 0).search('valgavoth');
    expect(decodeURIComponent(urls[0]!)).toContain('q=(valgavoth) game:paper prefer:notub');
    expect(page.total).toBe(2);
    expect((await page.next!()).cards).toHaveLength(1);
  });

  it('includes tokens and other extras when asked', async () => {
    const urls: string[] = [];
    const fetch: Fetch = async (url) => {
      urls.push(url);
      return respond(200, { data: [valgavoth] });
    };
    const client = new Scryfall(fetch, {}, 0);
    await client.search('t:dragon');
    await client.search('t:dragon', { extras: true });
    expect(urls[0]).not.toContain('include_extras');
    expect(urls[1]).toContain('include_extras=true');
  });

  it('leaves out Universes Beyond printings when asked', async () => {
    const urls: string[] = [];
    const fetch: Fetch = async (url) => {
      urls.push(decodeURIComponent(url));
      return respond(200, { data: [valgavoth] });
    };
    const client = new Scryfall(fetch, {}, 0);
    await client.search('sol ring', { hideUniversesBeyond: true });
    await client.searchTokens('treasure', { hideUniversesBeyond: true });
    await client.searchTokens('treasure');
    expect(urls[0]).toContain('q=(sol ring) game:paper not:universesbeyond prefer:notub');
    expect(urls[1]).toContain('game:paper not:universesbeyond (layout:token');
    expect(urls[2]).not.toContain('universesbeyond');
  });

  it('finds the ids of a card’s Universes Beyond printings', async () => {
    const urls: string[] = [];
    const fetch: Fetch = async (url) => {
      urls.push(decodeURIComponent(url));
      return respond(200, urls.length === 1 ? { data: [valgavoth], has_more: true, next_page: 'https://api.scryfall.com/next' } : { data: [{ ...valgavoth, id: 'other' }] });
    };
    const ids = await new Scryfall(fetch, {}, 0).universesBeyondPrintingIds('oracle-1');
    expect(urls[0]).toContain('oracleid:oracle-1 game:paper is:universesbeyond');
    expect([...ids]).toEqual([valgavoth.id, 'other']);
  });

  it('asks for a random card with standard artwork', async () => {
    const urls: string[] = [];
    const fetch: Fetch = async (url) => {
      urls.push(decodeURIComponent(url));
      return respond(200, valgavoth);
    };
    const card = await new Scryfall(fetch, {}, 0).randomArt({ hideUniversesBeyond: true });
    expect(urls[0]).toContain('/cards/random?');
    expect(urls[0]).toContain('layout:normal');
    expect(urls[0]).toContain('not:universesbeyond');
    expect(card?.artCrop).toBe('a.jpg');
    expect(card?.artist).toBe('Someone');
  });

  it('treats no results as an empty page', async () => {
    const page = await new Scryfall(async () => respond(404, {}), {}, 0).search('zzzz');
    expect(page.cards).toEqual([]);
  });

  it('spaces requests out', async () => {
    let clock = 0;
    const waits: number[] = [];
    const client = new Scryfall(async () => respond(200, { data: [] }), {}, 500, async (ms) => {
      waits.push(ms);
      clock += ms;
    }, () => clock);
    await client.search('a');
    await client.search('b');
    expect(waits).toEqual([500]);
  });

  it('pauses after Scryfall says too many requests', async () => {
    let clock = 0;
    const client = new Scryfall(async () => respond(429, {}, { 'retry-after': '60' }), {}, 0, async () => {}, () => clock);
    await expect(client.search('a')).rejects.toThrow('pause');
    clock = 59_000;
    await expect(client.named('Sol Ring')).rejects.toThrow('pause');
  });

  it('looks up cards in batches of 75', async () => {
    const bodies: string[] = [];
    const fetch: Fetch = async (_url, init) => {
      bodies.push(init!.body!);
      return respond(200, { data: [valgavoth], not_found: [] });
    };
    const ids = Array.from({ length: 80 }, (_, index) => ({ id: `id-${index}` }));
    const result = await new Scryfall(fetch, {}, 0).collection(ids);
    expect(bodies).toHaveLength(2);
    expect(result.cards).toHaveLength(2);
  });

  it('finds each linked token once, preferring the printing from the card\'s own set', async () => {
    const token = (id: string, set: string): ScryfallCard => ({
      ...valgavoth, id, oracle_id: 'oracle-treasure', name: 'Treasure', type_line: 'Token Artifact — Treasure', set, image_uris: { normal: 'n.jpg' },
    });
    const maker = (id: string, set: string, parts: string[]): ScryfallCard => ({
      ...valgavoth, id, set, all_parts: [{ id, component: 'combo_piece' }, ...parts.map((part) => ({ id: part, component: 'token' }))],
    });
    const urls: string[] = [];
    const fetch: Fetch = async (url, init) => {
      urls.push(url);
      if (url.includes('/cards/search')) return respond(200, { data: [token('t-dsc', 'tdsc')] });
      const ids = (JSON.parse(init!.body!) as { identifiers: { id: string }[] }).identifiers.map((entry) => entry.id);
      const all = [maker('a', 'dsc', ['t-other']), maker('b', 'dsc', ['t-other']), token('t-other', 'tmh3')];
      return respond(200, { data: all.filter((card) => ids.includes(card.id)) });
    };
    const found = await new Scryfall(fetch, {}, 0).relatedTokens(['a', 'b']);
    expect(found.map((card) => card.id)).toEqual(['t-dsc']);
    expect(urls.filter((url) => url.includes('/cards/search'))).toHaveLength(1);
  });
});

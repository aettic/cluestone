import { type Finish, type PrintedCard, finishes, readCommanderLegality, readPrices, rememberArtist } from '@cluestone/domain';

/**
 * Talks to Scryfall's API (https://scryfall.com/docs/api): card search,
 * a card's printings, and lookups by id or name. Ported from the plugin's
 * scryfall.ts.
 *
 * Scryfall asks apps to space out requests, so every request waits its turn
 * (about two a second), and a "too many requests" answer pauses all requests.
 */

/** The part of `fetch` this client uses, so tests can pass their own. */
export type Fetch = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{ status: number; json(): Promise<unknown>; headers: { get(name: string): string | null } }>;

interface Images {
  small?: string;
  normal?: string;
  art_crop?: string;
}

interface Face {
  name: string;
  type_line?: string;
  mana_cost?: string;
  oracle_text?: string;
  colors?: string[];
  power?: string;
  toughness?: string;
  loyalty?: string;
  defense?: string;
  artist?: string;
  image_uris?: Images;
  cmc?: number;
}

/** A card as Scryfall sends it (only the fields Cluestone reads). */
export interface ScryfallCard extends Face {
  id: string;
  oracle_id?: string;
  layout?: string;
  cmc?: number;
  color_identity?: string[];
  legalities?: { commander?: string };
  game_changer?: boolean;
  set: string;
  set_name?: string;
  collector_number: string;
  lang: string;
  finishes?: string[];
  promo_types?: string[];
  rarity?: string;
  prices?: Record<string, string | null>;
  card_faces?: Face[];
  all_parts?: { id: string; component: string }[];
}

interface ScryfallList {
  data: ScryfallCard[];
  has_more?: boolean;
  next_page?: string;
  total_cards?: number;
}

export interface CardPage {
  cards: PrintedCard[];
  total?: number;
  next?: () => Promise<CardPage>;
}

export class ScryfallError extends Error {}

const api = 'https://api.scryfall.com';

// Every platform Cluestone runs on has timers; the shared TypeScript settings leave out platform types.
declare function setTimeout(callback: () => void, ms: number): unknown;

function faceText(face: Face): string {
  const title = face.mana_cost ? `${face.name} ${face.mana_cost}` : face.name;
  const stats =
    face.power !== undefined && face.toughness !== undefined
      ? `${face.power}/${face.toughness}`
      : face.loyalty !== undefined
        ? `Loyalty: ${face.loyalty}`
        : face.defense !== undefined
          ? `Defense: ${face.defense}`
          : undefined;
  return [title, face.type_line, face.oracle_text, stats].filter(Boolean).join('\n');
}

/** Maps Scryfall's card into the printing and Oracle facts Cluestone caches. */
export function toPrintedCard(card: ScryfallCard): PrintedCard {
  const faces = card.card_faces?.length ? card.card_faces : [card];
  const imageFaces = card.image_uris ? [card.image_uris] : faces.map((face) => face.image_uris).filter((images) => !!images);
  const manaCost = card.layout === 'split' ? (card.mana_cost ?? faces.map((face) => face.mana_cost ?? '').join(' // ')) : (faces[0]?.mana_cost ?? card.mana_cost);
  const artists = [...new Set(faces.map((face) => face.artist?.trim()).filter(Boolean))];
  const printed: PrintedCard = {
    id: card.id,
    // Reversible cards keep their oracle id on each face.
    oracleId: card.oracle_id ?? (card.card_faces?.[0] as { oracle_id?: string } | undefined)?.oracle_id ?? card.id,
    name: card.name,
    typeLine: card.type_line ?? (faces.map((face) => face.type_line).filter(Boolean).join(' // ') || undefined),
    manaCost: manaCost || undefined,
    manaValue: card.cmc ?? faces[0]?.cmc,
    oracleText: faces.map(faceText).join('\n\n') || undefined,
    colors: card.colors ?? [...new Set(faces.flatMap((face) => face.colors ?? []))],
    colorIdentity: card.color_identity ?? [],
    commanderLegality: readCommanderLegality(card.legalities?.commander),
    gameChanger: card.game_changer === true,
    set: card.set,
    setName: card.set_name,
    collectorNumber: card.collector_number,
    language: card.lang,
    finishes: (card.finishes ?? []).filter((finish): finish is Finish => (finishes as readonly string[]).includes(finish)),
    promoTypes: card.promo_types ?? [],
    rarity: card.rarity,
    prices: readPrices(card.prices),
    artist: card.artist?.trim() || artists.join(' & ') || undefined,
    images: imageFaces.map(({ small, normal }) => ({ small, normal })),
    artCrop: imageFaces[0]?.art_crop,
  };
  rememberArtist(printed.artCrop, printed.artist);
  return printed;
}

export interface SearchOptions {
  /** Include tokens, emblems, art cards and the like. */
  extras?: boolean;
  /** Leave out Universes Beyond printings. */
  hideUniversesBeyond?: boolean;
}

function withoutUniversesBeyond(hide: boolean): string {
  return hide ? 'not:universesbeyond ' : '';
}

function query(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
}

export class Scryfall {
  private nextRequest = 0;
  private blockedUntil = 0;

  /**
   * @param fetch the platform's fetch
   * @param headers extra headers; Scryfall asks native apps for a User-Agent naming the app
   * @param spacing milliseconds between requests
   */
  constructor(
    private fetch: Fetch,
    private headers: Record<string, string> = {},
    private spacing = 550,
    private sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    private now: () => number = () => Date.now(),
  ) {}

  /**
   * Cards matching a search, one paper printing each (avoiding Universes Beyond art where there is a choice),
   * using Scryfall's search syntax: "sol ring", "t:legendary c:bg", ...
   * With extras, tokens, emblems, art cards and the like are included too (for picking a deck's artwork).
   * With hideUniversesBeyond, Universes Beyond printings are left out, so a card printed only there doesn't show.
   */
  search(text: string, { extras = false, hideUniversesBeyond = false }: SearchOptions = {}): Promise<CardPage> {
    const params: Record<string, string> = { q: `(${text}) game:paper ${withoutUniversesBeyond(hideUniversesBeyond)}prefer:notub`, unique: 'cards' };
    if (extras) params.include_extras = 'true';
    return this.page(`${api}/cards/search?${query(params)}`);
  }

  /**
   * Every card name Scryfall Tagger gives a role (otag:ramp …), for the deck's
   * default card roles. Several thousand names, fetched page by page.
   */
  async cardNamesWithRole(role: string): Promise<string[]> {
    const names = new Set<string>();
    let page: CardPage | undefined = await this.page(`${api}/cards/search?${query({ q: `otag:${role} game:paper`, unique: 'cards' })}`);
    while (page) {
      for (const card of page.cards) names.add(card.name);
      page = page.next ? await page.next() : undefined;
    }
    return [...names].sort();
  }

  /** Tokens, emblems and other game aids matching a search ("treasure", "zombie"), for a deck's token list. */
  searchTokens(text: string, { hideUniversesBeyond = false }: Pick<SearchOptions, 'hideUniversesBeyond'> = {}): Promise<CardPage> {
    const aliases: Record<string, string> = { roles: 't:role', dungeons: 't:dungeon', 'day/night': 'name:"Day // Night"' };
    text = aliases[text.trim().toLowerCase().replace(/\s*\/+\s*/g, '/')] ?? text;
    const scope = '(layout:token or layout:double_faced_token or layout:emblem or t:dungeon or settype:token)';
    return this.page(
      `${api}/cards/search?${query({ q: `(${text}) game:paper ${withoutUniversesBeyond(hideUniversesBeyond)}${scope}`, unique: 'cards', include_extras: 'true' })}`,
    );
  }

  /** Every paper printing of a card, newest first. */
  printings(oracleId: string): Promise<CardPage> {
    return this.page(
      `${api}/cards/search?${query({ q: `oracleid:${oracleId} game:paper`, unique: 'prints', order: 'released', dir: 'desc', include_extras: 'true', include_variations: 'true' })}`,
    );
  }

  /**
   * The ids of a card's Universes Beyond printings. Scryfall's card data has no
   * field for this, so it asks Scryfall's own is:universesbeyond search.
   */
  async universesBeyondPrintingIds(oracleId: string): Promise<Set<string>> {
    const ids = new Set<string>();
    let page: CardPage | undefined = await this.page(
      `${api}/cards/search?${query({ q: `oracleid:${oracleId} game:paper is:universesbeyond`, unique: 'prints', include_extras: 'true', include_variations: 'true' })}`,
    );
    while (page) {
      for (const card of page.cards) ids.add(card.id);
      page = page.next ? await page.next() : undefined;
    }
    return ids;
  }

  /**
   * A random card with standard-shaped artwork, for art slideshows. Only the plain `normal` layout counts:
   * split (Rooms too), flip, double-faced, saga, battle, planar and the like have art that is cut differently,
   * and the outer screen of iPhone Duo is too small to show those well. Undefined if Scryfall sent no art.
   */
  async randomArt({ hideUniversesBeyond = false }: Pick<SearchOptions, 'hideUniversesBeyond'> = {}): Promise<PrintedCard | undefined> {
    const q = `layout:normal game:paper lang:en -is:funny -is:digital ${withoutUniversesBeyond(hideUniversesBeyond)}`.trim();
    const response = await this.request(`${api}/cards/random?${query({ q })}`);
    if (response.status === 404) return undefined;
    if (response.status !== 200) throw new ScryfallError(`Scryfall returned HTTP ${response.status}.`);
    const card = toPrintedCard((await response.json()) as ScryfallCard);
    return card.artCrop ? card : undefined;
  }

  /** A card by its exact name, or undefined if there is none. */
  async named(name: string, set?: string): Promise<PrintedCard | undefined> {
    const response = await this.request(`${api}/cards/named?${query(set ? { exact: name, set } : { exact: name })}`);
    if (response.status === 404) return undefined;
    if (response.status !== 200) throw new ScryfallError(`Scryfall returned HTTP ${response.status}.`);
    return toPrintedCard((await response.json()) as ScryfallCard);
  }

  /**
   * Looks up many cards at once (75 per request), by printing id or by set and
   * collector number. Returns the cards found and the identifiers that weren't.
   */
  async collection(
    identifiers: readonly ({ id: string } | { set: string; collector_number: string } | { name: string; set?: string })[],
  ): Promise<{ cards: PrintedCard[]; notFound: unknown[] }> {
    const { cards, notFound } = await this.rawCollection(identifiers);
    return { cards: cards.map(toPrintedCard), notFound };
  }

  /**
   * The tokens, emblems and game aids (Monarch, Initiative, Clue, ...) that Scryfall links to these
   * printings through all_parts. One of each, however many cards make it, in the order first met; for
   * each, the printing from the same set as the card that makes it when there is one (else the linked
   * one). Tokens that need a search to find that printing cost a request each, so it is skipped for
   * ones already in the set.
   */
  async relatedTokens(printingIds: readonly string[], { hideUniversesBeyond = false }: Pick<SearchOptions, 'hideUniversesBeyond'> = {}): Promise<PrintedCard[]> {
    const sources = (await this.rawCollection([...new Set(printingIds)].map((id) => ({ id })))).cards;
    const linked = (card: ScryfallCard) =>
      (card.all_parts ?? []).filter((part) => part.component === 'token' && part.id !== card.id).map((part) => part.id);
    const tokens = new Map(
      (await this.rawCollection([...new Set(sources.flatMap(linked))].map((id) => ({ id })))).cards.map((card) => [card.id, toPrintedCard(card)]),
    );
    const found = new Map<string, PrintedCard>();
    const searched = new Map<string, PrintedCard | undefined>();
    for (const source of sources) {
      for (const id of linked(source)) {
        const token = tokens.get(id);
        if (!token || !token.images.length) continue;
        const key = token.oracleId;
        const inSet = (card: PrintedCard) => card.set === source.set || card.set === `t${source.set}`;
        if (found.has(key) && inSet(found.get(key)!)) continue;
        let chosen = token;
        if (!inSet(token) && /^[a-z0-9]+$/i.test(source.set)) {
          const lookup = `${key}|${source.set}`;
          if (!searched.has(lookup)) {
            const page = await this.searchTokens(`oracleid:${key} (set:${source.set} or set:t${source.set})`, { hideUniversesBeyond });
            searched.set(lookup, page.cards.find((card) => card.oracleId === key && card.images.length > 0));
          }
          chosen = searched.get(lookup) ?? token;
        }
        // The first copy found stays unless a later source's own set has a printing.
        if (!found.has(key) || inSet(chosen)) found.set(key, chosen);
      }
    }
    return [...found.values()];
  }

  private async rawCollection(
    identifiers: readonly ({ id: string } | { set: string; collector_number: string } | { name: string; set?: string })[],
  ): Promise<{ cards: ScryfallCard[]; notFound: unknown[] }> {
    const cards: ScryfallCard[] = [];
    const notFound: unknown[] = [];
    for (let start = 0; start < identifiers.length; start += 75) {
      const response = await this.request(`${api}/cards/collection`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifiers: identifiers.slice(start, start + 75) }),
      });
      if (response.status !== 200) throw new ScryfallError(`Scryfall returned HTTP ${response.status}.`);
      const result = (await response.json()) as { data: ScryfallCard[]; not_found?: unknown[] };
      cards.push(...result.data);
      notFound.push(...(result.not_found ?? []));
    }
    return { cards, notFound };
  }

  private async page(url: string): Promise<CardPage> {
    const response = await this.request(url);
    if (response.status === 404) return { cards: [], total: 0 };
    if (response.status === 400) throw new ScryfallError('Scryfall couldn’t read that search. Check the spelling or the search terms.');
    if (response.status !== 200) throw new ScryfallError(`Scryfall returned HTTP ${response.status}.`);
    const list = (await response.json()) as ScryfallList;
    const next = list.has_more && list.next_page;
    return {
      cards: list.data.map(toPrintedCard),
      total: list.total_cards,
      next: next && next.startsWith(`${api}/`) ? () => this.page(next) : undefined,
    };
  }

  private async request(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
    const blocked = () => this.now() < this.blockedUntil;
    if (blocked()) throw new ScryfallError('Scryfall is asking for a pause. Try again in a minute.');
    const now = this.now();
    const start = Math.max(now, this.nextRequest);
    this.nextRequest = start + this.spacing;
    if (start > now) await this.sleep(start - now);
    if (blocked()) throw new ScryfallError('Scryfall is asking for a pause. Try again in a minute.');
    let response;
    try {
      response = await this.fetch(url, { ...init, headers: { Accept: 'application/json', ...this.headers, ...init.headers } });
    } catch {
      throw new ScryfallError('Couldn’t reach Scryfall. Check your internet connection.');
    }
    if (response.status === 429) {
      const retryAfter = Number(response.headers.get('retry-after'));
      this.blockedUntil = this.now() + Math.max(30, retryAfter || 0) * 1000;
      throw new ScryfallError('Scryfall is asking for a pause. Try again in a minute.');
    }
    return response;
  }
}

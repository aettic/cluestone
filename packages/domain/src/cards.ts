/**
 * The card and deck shapes the domain rules work on.
 *
 * These are deliberately small: only the fields the rules need. The database
 * stores more (see database/cards.md and database/decks.md), and the app maps
 * rows into these shapes before calling the rules.
 */

export const commanderLegalities = ['legal', 'not_legal', 'banned', 'restricted'] as const;
export type CommanderLegality = (typeof commanderLegalities)[number];

export function readCommanderLegality(value: unknown): CommanderLegality | undefined {
  return commanderLegalities.find((status) => status === value);
}

/** Oracle-level facts about a card, as cached from Scryfall. */
export interface CardInfo {
  name: string;
  oracleId?: string;
  typeLine?: string;
  manaCost?: string;
  manaValue?: number;
  oracleText?: string;
  colorIdentity?: readonly string[];
  commanderLegality?: CommanderLegality;
  gameChanger?: boolean;
}

export const deckSections = ['main', 'maybeboard', 'tokens'] as const;
export type DeckSection = (typeof deckSections)[number];

/** One line of a deck list: a card, how many copies, and the player's tags on it. */
export interface DeckCard {
  card: CardInfo;
  quantity: number;
  section: DeckSection;
  commander: boolean;
  /** Card statuses such as owned, proxy or a custom status. */
  statuses?: readonly string[];
  /** Custom roles, or built-in roles added back by the player. */
  addedRoles?: readonly string[];
  /** Built-in roles the player removed for this card in this deck. */
  removedRoles?: readonly string[];
}

/** Cards that count toward the deck: the main section, commanders included. */
export function mainCards<T extends Pick<DeckCard, 'section'>>(cards: readonly T[]): T[] {
  return cards.filter((card) => card.section === 'main');
}

/**
 * The main type of a card's first face, for example "Land" for
 * "Basic Land — Forest" or "Creature" for "Legendary Creature — Demon".
 * Ported from the plugin's card-rules.ts.
 */
export function primaryCardType(typeLine: string | undefined): string {
  const front = typeLine?.split('//')[0]?.split(/[—–]/)[0]?.trim();
  return front?.split(/\s+/).pop() || 'Unknown type';
}

export function isLand(card: Pick<CardInfo, 'typeLine'>): boolean {
  return primaryCardType(card.typeLine) === 'Land';
}

/** WUBRG order, used wherever colors are listed. */
export const colorOrder = ['W', 'U', 'B', 'R', 'G'] as const;
export type Color = (typeof colorOrder)[number];

export const finishes = ['nonfoil', 'foil', 'etched'] as const;
export type Finish = (typeof finishes)[number];

/** A card face's images on Scryfall's image server. */
export interface FaceImages {
  small?: string;
  normal?: string;
}

/**
 * One exact printing of a card with its Oracle facts: what Cluestone caches
 * from Scryfall so decks work offline (database/cards.md).
 */
export interface PrintedCard {
  /** Scryfall's id for this printing. */
  id: string;
  oracleId: string;
  name: string;
  typeLine?: string;
  manaCost?: string;
  manaValue?: number;
  /** Rules text of every face, with power and toughness or loyalty. */
  oracleText?: string;
  colors: string[];
  colorIdentity: string[];
  commanderLegality?: CommanderLegality;
  gameChanger: boolean;
  set: string;
  setName?: string;
  collectorNumber: string;
  language: string;
  finishes: Finish[];
  promoTypes: string[];
  /** common, uncommon, rare, mythic, special or bonus. Missing on cards cached before it was saved. */
  rarity?: string;
  artist?: string;
  /** One entry per face that has its own image. */
  images: FaceImages[];
  artCrop?: string;
}

/**
 * Whether a card can be a commander: a legendary creature, text that says so, or a Background (an
 * Enchantment — Background), which is a second commander next to a commander that can "Choose a Background".
 */
export function canBeCommander(card: Pick<PrintedCard, 'typeLine' | 'oracleText'>): boolean {
  const front = card.typeLine?.split('//')[0] ?? '';
  return (
    (/\bLegendary\b/.test(front) && /\b(?:Creature|Vehicle|Spacecraft)\b/.test(front)) ||
    isBackground(card) ||
    /can be your commander/i.test(card.oracleText ?? '')
  );
}

/** An Enchantment — Background, such as Criminal Past. */
export function isBackground(card: Pick<PrintedCard, 'typeLine'>): boolean {
  return /\bEnchantment\b.*\bBackground\b/.test(card.typeLine?.split('//')[0] ?? '');
}

/** A commander that has "Choose a Background", so a Background can join it as a second commander. */
export function choosesBackground(card: Pick<PrintedCard, 'oracleText'>): boolean {
  return /\bchoose a background\b/i.test(card.oracleText ?? '');
}

/**
 * Who illustrated each art crop shown in the app, by the crop's image address. Cards are read in
 * many places and their art is passed around as a bare address, so whatever reads a card notes
 * its artist here and anything that draws the art can add Scryfall's required credit.
 */
const artists = new Map<string, string>();

export function rememberArtist(artCrop: string | undefined, artist: string | undefined): void {
  if (artCrop && artist) artists.set(artCrop, artist);
}

export function artistForArt(artCrop: string | undefined): string | undefined {
  return artCrop ? artists.get(artCrop) : undefined;
}

/**
 * Deck artwork is saved as a printing id. A double-faced card's back face is saved as that id with
 * this suffix, so every place that looks art up by id follows it with no schema change.
 */
export const backArtworkSuffix = ':back';

/** The printing an artwork value points at, and whether it is that card's back face. */
export function parseArtworkId(value: string): { printingId: string; back: boolean } {
  return value.endsWith(backArtworkSuffix)
    ? { printingId: value.slice(0, -backArtworkSuffix.length), back: true }
    : { printingId: value, back: false };
}

/**
 * The art crop of a printing's back face, or undefined for a single-faced card. Only the front's
 * crop is stored, but Scryfall serves every face's crop at the same path as its card image.
 */
export function backArtCrop(card: Pick<PrintedCard, 'images'>): string | undefined {
  return card.images[1]?.normal?.replace('/normal/', '/art_crop/');
}

/** The card as deck artwork shows it: with `back`, the back face's art under the back artwork id. */
export function asArtwork(card: PrintedCard, back: boolean): PrintedCard {
  const art = back ? backArtCrop(card) : undefined;
  return art ? { ...card, id: card.id + backArtworkSuffix, artCrop: art } : card;
}

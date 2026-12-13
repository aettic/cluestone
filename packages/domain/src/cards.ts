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

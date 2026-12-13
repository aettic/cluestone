/**
 * Deck statistics, following docs/stats.md.
 * Ported from the plugin's deck-stats.ts, with the app's deliberate changes
 * marked "App rule".
 */
import { type CardInfo, type DeckCard, colorOrder, isLand, mainCards } from './cards';

export const pipCodes = ['W', 'U', 'B', 'R', 'G', 'C'] as const;
export type Pip = (typeof pipCodes)[number];

/** The highest mana curve bucket; it is shown as "8+". */
export const maxCurveBucket = 8;

/** Sum of quantities in the main section, commanders included. */
export function mainCount(cards: readonly DeckCard[]): number {
  return mainCards(cards).reduce((total, card) => total + card.quantity, 0);
}

/** Sum of quantities in each section, for the section headers. */
export function sectionCounts(cards: readonly DeckCard[]): Record<DeckCard['section'], number> {
  const counts = { main: 0, maybeboard: 0, tokens: 0 };
  for (const card of cards) counts[card.section] += card.quantity;
  return counts;
}

/** The curve bucket for a card: floor(mana value), capped at 8. Lands and unknown values have none. */
export function manaBucket(card: CardInfo): number | undefined {
  if (isLand(card) || card.manaValue === undefined) return undefined;
  return Math.min(maxCurveBucket, Math.floor(card.manaValue));
}

/** Splits a mana cost into its symbols, each split on "/" for hybrid costs: "{W/U}{2}" → [["W","U"],["2"]]. */
export function costSymbols(cost: string): string[][] {
  return Array.from(cost.matchAll(/\{([^}]+)\}/g), ([, token]) => token?.split('/') ?? []);
}

export interface ManaStats {
  /** Copies per bucket, index 0 to 8 (8 means 8 or more). */
  curve: number[];
  /** Pips per color letter, counted once per copy. */
  pips: Record<Pip, number>;
  /** sum(quantity × mana value) over counted cards. */
  manaTotal: number;
  /** Copies with a known mana value (the average's denominator). */
  counted: number;
  /** Non-land copies with no known mana value or cost. */
  missing: number;
}

/** Mana curve, pips and average inputs over the main section. Lands are excluded. */
export function manaStats(cards: readonly DeckCard[]): ManaStats {
  const curve = Array<number>(maxCurveBucket + 1).fill(0);
  const pips: Record<Pip, number> = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
  let manaTotal = 0;
  let counted = 0;
  let missing = 0;
  for (const { card, quantity } of mainCards(cards)) {
    if (isLand(card)) continue;
    if (card.manaValue === undefined || card.manaCost === undefined) missing += quantity;
    const bucket = manaBucket(card);
    if (bucket !== undefined && card.manaValue !== undefined) {
      curve[bucket] = (curve[bucket] ?? 0) + quantity;
      manaTotal += card.manaValue * quantity;
      counted += quantity;
    }
    for (const parts of costSymbols(card.manaCost ?? '')) {
      for (const code of pipCodes) if (parts.includes(code)) pips[code] += quantity;
    }
  }
  return { curve, pips, manaTotal, counted, missing };
}

/** Average mana value to two decimals, or undefined when no card has a known mana value. */
export function averageManaValue(stats: Pick<ManaStats, 'manaTotal' | 'counted'>): number | undefined {
  if (stats.counted === 0) return undefined;
  return Math.round((stats.manaTotal / stats.counted) * 100) / 100;
}

/** Each color's share of all pips, from 0 to 1. Empty when there are no pips. */
export function pipShares(pips: Record<Pip, number>): Partial<Record<Pip, number>> {
  const total = pipCodes.reduce((sum, code) => sum + pips[code], 0);
  if (total === 0) return {};
  return Object.fromEntries(pipCodes.map((code) => [code, pips[code] / total]));
}

/**
 * Whether a card shows under a mana color filter.
 *
 * - No filter: every card shows.
 * - Lands and cards with no cost never match a filter (as in the plugin).
 * - App rule: a cost with explicit colorless mana ({C}) matches only when the
 *   filter includes C. (The plugin showed those cards under every color.)
 * - A cost with colored pips matches when any of its colors is in the filter.
 * - Generic-only costs such as {3} match any filter, as in the plugin.
 */
export function matchesCostFilter(card: CardInfo, filter: ReadonlySet<Pip> | readonly Pip[]): boolean {
  const selected = new Set(filter);
  if (selected.size === 0) return true;
  if (isLand(card) || !card.manaCost) return false;
  const symbols = new Set(costSymbols(card.manaCost).flat());
  if (symbols.has('C')) return selected.has('C');
  const colors = pipCodes.filter((code) => code !== 'C' && symbols.has(code));
  if (colors.length === 0) return true;
  return colors.some((code) => selected.has(code));
}

/** Copies per status, plus Game Changer and "untagged" (copies with no status). Main section only. */
export function statusCounts(cards: readonly DeckCard[]): { counts: Map<string, number>; gameChanger: number; untagged: number } {
  const counts = new Map<string, number>();
  let gameChanger = 0;
  let untagged = 0;
  for (const { card, quantity, statuses } of mainCards(cards)) {
    const unique = new Set(statuses ?? []);
    for (const status of unique) counts.set(status, (counts.get(status) ?? 0) + quantity);
    if (card.gameChanger) gameChanger += quantity;
    if (unique.size === 0) untagged += quantity;
  }
  return { counts, gameChanger, untagged };
}

/**
 * The deck's color identity: the union of its commanders' identities, in WUBRG order.
 * A colorless commander gives []. With no commanders, [] as well.
 * If any commander's identity is unknown, the previous identity is kept.
 */
export function deckColorIdentity(cards: readonly DeckCard[], previous?: readonly string[]): string[] | undefined {
  const commanders = cards.filter((card) => card.commander);
  if (commanders.some(({ card }) => card.colorIdentity === undefined)) return previous ? [...previous] : undefined;
  const colors = new Set(commanders.flatMap(({ card }) => card.colorIdentity ?? []));
  return colorOrder.filter((code) => colors.has(code));
}

const basicLandColors: Record<string, Pip> = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G', Wastes: 'C' };

/**
 * The mana colors a card can make, read from its rules text ("Add {B} or {R}")
 * and basic land types. App rule: "one mana of any color" counts only for the
 * deck's color identity, the colors it will actually be used for; each copy
 * counts once for each color it can make; costs to activate are ignored.
 */
export function producedColors(card: Pick<CardInfo, 'typeLine' | 'oracleText'>, identity: readonly string[] = []): Set<Pip> {
  const colors = new Set<Pip>();
  const front = card.typeLine?.split('//')[0] ?? '';
  for (const [type, code] of Object.entries(basicLandColors)) if (new RegExp(`\\b${type}\\b`).test(front)) colors.add(code);
  for (const line of card.oracleText?.split('\n') ?? []) {
    const add = /\badd\b([^.]*)/i.exec(line)?.[1];
    if (!add) continue;
    if (/mana of any (one )?colou?r|mana in any combination of colou?rs/i.test(add)) {
      for (const code of colorOrder) if (identity.includes(code)) colors.add(code);
    }
    for (const parts of costSymbols(add)) for (const code of pipCodes) if (parts.includes(code)) colors.add(code);
  }
  return colors;
}

/** Copies in the main section that can make each color of mana, commanders included. "Any color" counts for the deck's identity. */
export function manaProduction(cards: readonly DeckCard[], identity: readonly string[] = []): Record<Pip, number> {
  const production: Record<Pip, number> = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
  for (const { card, quantity } of mainCards(cards)) for (const code of producedColors(card, identity)) production[code] += quantity;
  return production;
}

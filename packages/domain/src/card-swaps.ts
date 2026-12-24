import { primaryCardType } from './cards';

/** A card that went out of or came into a deck, with what helps guess which card it was swapped for. */
export interface SwapCard {
  /** The Oracle card. */
  key: string;
  name: string;
  /** How many copies went out or came in. */
  copies: number;
  typeLine?: string;
  manaValue?: number;
  colors?: readonly string[];
  roles?: ReadonlySet<string>;
  commander?: boolean;
}

/** The player's own answer: this card was replaced by that one, or (null) by nothing. */
export interface SwapChoice {
  out: string;
  in: string | null;
}

export interface CardSwap {
  out: string;
  in: string;
  /** How many copies were swapped. */
  copies: number;
  /** Set by the player rather than guessed. */
  chosen: boolean;
}

export interface CardSwaps {
  swaps: CardSwap[];
  /** Copies that went out with nothing in their place, by card. */
  onlyOut: Map<string, number>;
  /** Copies that came in without replacing anything, by card. */
  onlyIn: Map<string, number>;
}

/** The part of two sets they share, from 0 to 1; 0 when either is empty. */
function overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  const shared = [...a].filter((item) => b.has(item)).length;
  return shared === 0 ? 0 : shared / new Set([...a, ...b]).size;
}

function typeOf(card: SwapCard): string | undefined {
  return card.typeLine ? primaryCardType(card.typeLine) : undefined;
}

/** Subtypes, such as the Elf and Druid of "Creature — Elf Druid". */
function subtypes(card: SwapCard): Set<string> {
  return new Set((card.typeLine?.split('//')[0]?.split('—')[1] ?? '').split(/\s+/).filter(Boolean));
}

/**
 * How alike two cards are, for guessing that one took the other's place. Card type and mana value
 * count most; roles, colors and subtypes decide between cards that match equally well. A commander
 * is replaced by a commander, and a land by a land, before anything else.
 */
export function swapLikeness(out: SwapCard, into: SwapCard): number {
  const types = [typeOf(out), typeOf(into)];
  const lands = types.filter((type) => type === 'Land').length;
  let score = 0;
  if (out.commander && into.commander) score += 20;
  else if (out.commander || into.commander) score -= 20;
  if (lands === 2) score += 10;
  else if (lands === 1) score -= 10;
  else {
    if (types[0] !== undefined && types[0] === types[1]) score += 4;
    if (out.manaValue !== undefined && into.manaValue !== undefined) score += Math.max(0, 4 - Math.abs(out.manaValue - into.manaValue));
  }
  score += 2 * overlap(out.roles ?? new Set(), into.roles ?? new Set());
  score += 0.5 * overlap(new Set(out.colors ?? []), new Set(into.colors ?? []));
  score += 0.5 * overlap(subtypes(out), subtypes(into));
  return score;
}

/**
 * Pairs the cards that went out with the cards that came in. The player's choices go first (an
 * earlier one wins where two can't both be true, and one naming a card that isn't here is skipped);
 * the rest is guessed, the most alike cards first. What's left over when more went one way than the
 * other stays unpaired.
 */
export function pairSwaps(out: readonly SwapCard[], into: readonly SwapCard[], choices: readonly SwapChoice[] = []): CardSwaps {
  const leftOut = new Map(out.map((card) => [card.key, card.copies]));
  const leftIn = new Map(into.map((card) => [card.key, card.copies]));
  const swaps: CardSwap[] = [];
  const take = (from: string, to: string, chosen: boolean) => {
    const copies = Math.min(leftOut.get(from) ?? 0, leftIn.get(to) ?? 0);
    if (copies === 0) return;
    leftOut.set(from, leftOut.get(from)! - copies);
    leftIn.set(to, leftIn.get(to)! - copies);
    swaps.push({ out: from, in: to, copies, chosen });
  };
  // Copies the player said nothing replaced: kept out of the guessing.
  const alone = new Map<string, number>();
  for (const choice of choices) {
    if (choice.in !== null) take(choice.out, choice.in, true);
    else if ((leftOut.get(choice.out) ?? 0) > 0) {
      alone.set(choice.out, leftOut.get(choice.out)!);
      leftOut.set(choice.out, 0);
    }
  }
  const guesses = out
    .flatMap((from) => into.map((to) => ({ from, to, score: swapLikeness(from, to) })))
    .sort((a, b) => b.score - a.score || a.from.name.localeCompare(b.from.name) || a.to.name.localeCompare(b.to.name));
  for (const { from, to } of guesses) take(from.key, to.key, false);
  for (const [key, copies] of alone) leftOut.set(key, copies);
  const order = new Map(out.map((card, index) => [card.key, index]));
  const some = (left: Map<string, number>) => new Map([...left].filter(([, copies]) => copies > 0));
  return { swaps: swaps.sort((a, b) => order.get(a.out)! - order.get(b.out)!), onlyOut: some(leftOut), onlyIn: some(leftIn) };
}

/**
 * The player's choices after a new one, which goes first; older ones it contradicts are dropped.
 * `was` is the pair it corrects, and `copies` how many copies of its cards changed: a card with
 * several can keep its other pairs.
 */
export function chooseSwap(choices: readonly SwapChoice[], choice: SwapChoice, copies: { out: number; in: number }, was?: SwapChoice): SwapChoice[] {
  const kept = choices.filter((older) => {
    if (was && older.out === was.out && older.in === was.in) return false;
    if (older.out === choice.out && (older.in === choice.in || older.in === null || choice.in === null || copies.out === 1)) return false;
    return !(older.in !== null && older.in === choice.in && copies.in === 1);
  });
  return [choice, ...kept];
}

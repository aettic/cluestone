/**
 * Second commanders and companions.
 *
 * A Commander deck can have up to two commanders when they pair (Partner and its variants, Partner with a
 * named card, Choose a Background, Doctor's companion) and up to one companion, a card kept outside the
 * 100-card deck. Like the rest of the legality rules, these only produce notes; nothing is blocked.
 */
import { type CardInfo, isBackground, isLand } from './cards';

/** One way a card says it can be paired with another commander. */
export type PairingAbility =
  | { kind: 'partner' }
  /** "Partner—Friends forever", "Partner—Survivors", "Partner—Father & son", "Partner—Character select": only the same variant pairs. */
  | { kind: 'variant'; variant: string }
  | { kind: 'partnerWith'; name: string }
  | { kind: 'background' }
  | { kind: 'doctorsCompanion' };

const faces = (card: Pick<CardInfo, 'name'>) => card.name.split(' // ').map((name) => name.trim().toLowerCase());

/** Reads a card's pairing abilities from its rules text. A card can have several. */
export function pairingAbilities(card: Pick<CardInfo, 'oracleText'>): PairingAbility[] {
  const found: PairingAbility[] = [];
  for (const raw of card.oracleText?.split(/\r?\n/) ?? []) {
    const line = raw.trim();
    const withName = /^Partner with ([^(]+?)\s*(?:\(|$)/i.exec(line);
    const variant = /^Partner\s*[—–-]\s*([^(]+?)\s*(?:\(|$)/i.exec(line);
    if (withName) found.push({ kind: 'partnerWith', name: withName[1]!.toLowerCase() });
    else if (variant) found.push({ kind: 'variant', variant: variant[1]!.toLowerCase() });
    else if (/^Partner\s*(?:\(|$)/i.test(line)) found.push({ kind: 'partner' });
    else if (/^Friends forever\s*(?:\(|$)/i.test(line)) found.push({ kind: 'variant', variant: 'friends forever' });
    else if (/^Choose a Background\b/i.test(line)) found.push({ kind: 'background' });
    else if (/^Doctor’s companion\b|^Doctor's companion\b/i.test(line)) found.push({ kind: 'doctorsCompanion' });
  }
  return found;
}

/** A legendary Time Lord Doctor creature, who a "Doctor's companion" can join. */
export function isTimeLordDoctor(card: Pick<CardInfo, 'typeLine'>): boolean {
  const front = card.typeLine?.split('//')[0] ?? '';
  return /\bLegendary\b/.test(front) && /\bCreature\b/.test(front) && /\bTime Lord\b/.test(front) && /\bDoctor\b/.test(front);
}

function pairs(a: CardInfo, b: CardInfo): boolean {
  const abilitiesA = pairingAbilities(a);
  const abilitiesB = pairingAbilities(b);
  const named = (abilities: PairingAbility[], other: CardInfo) =>
    abilities.some((ability) => ability.kind === 'partnerWith' && faces(other).includes(ability.name));
  if (named(abilitiesA, b) && named(abilitiesB, a)) return true;
  if (abilitiesA.some((x) => x.kind === 'partner') && abilitiesB.some((x) => x.kind === 'partner')) return true;
  if (
    abilitiesA.some((x) => x.kind === 'variant' && abilitiesB.some((y) => y.kind === 'variant' && y.variant === x.variant))
  ) {
    return true;
  }
  const background = (x: CardInfo, y: CardInfo) =>
    pairingAbilities(x).some((ability) => ability.kind === 'background') && isBackground(y);
  if (background(a, b) || background(b, a)) return true;
  const doctor = (x: CardInfo, y: CardInfo) =>
    pairingAbilities(x).some((ability) => ability.kind === 'doctorsCompanion') && isTimeLordDoctor(y);
  return doctor(a, b) || doctor(b, a);
}

/** Why `second` can't be the second commander next to `first`, or undefined if the two can be paired. */
export function pairingProblem(first: CardInfo, second: CardInfo): string | undefined {
  if (pairs(first, second)) return undefined;
  return `Can’t be a second commander with ${first.name}: they need matching Partner abilities, Partner with each other, a Background for Choose a Background, or a Time Lord Doctor for Doctor’s companion`;
}

export interface CompanionCheck {
  /** Reasons the companion isn't legal in this deck. Empty when nothing was found wrong. */
  problems: string[];
  /** Set when part of the rules couldn't be checked from the card data, so the person can check it by hand. */
  unchecked?: string;
}

const typesOf = (card: CardInfo): string[] =>
  (card.typeLine?.split('//')[0]?.split(/[—–]/, 1)[0] ?? '').trim().split(/\s+/).filter(Boolean);
const subtypesOf = (card: CardInfo): string[] =>
  (card.typeLine?.split('//')[0]?.split(/[—–]/)[1] ?? '').trim().split(/\s+/).filter(Boolean);
const isPermanent = (card: CardInfo) => !typesOf(card).some((type) => type === 'Instant' || type === 'Sorcery');
const manaValueOf = (card: CardInfo) => (isLand(card) ? 0 : card.manaValue);
const isNonland = (card: CardInfo) => !isLand(card);

/** The tokens of a mana cost, such as "{1}{R}{R}" → ["{1}", "{R}", "{R}"]. */
const symbols = (cost: string | undefined) => cost?.match(/\{[^}]+\}/g) ?? [];

type Condition = { text: string; allows: (card: CardInfo, deck: readonly CardInfo[]) => boolean | undefined };

/** The deck condition of each companion, by the part of its name before the comma. `undefined` means the card data can't say. */
const conditions: Record<string, Condition> = {
  gyruda: { text: 'every card must have an even mana value', allows: (c) => manaValueOf(c) === undefined ? undefined : manaValueOf(c)! % 2 === 0 },
  jegantha: {
    text: 'no card may have more than one of the same mana symbol in its mana cost',
    allows: (c) => {
      const all = symbols(c.manaCost);
      return new Set(all).size === all.length;
    },
  },
  kaheera: {
    text: 'each creature card must be a Cat, Elemental, Nightmare, Dinosaur or Beast',
    allows: (c) =>
      !typesOf(c).includes('Creature') ||
      /\bchangeling\b/i.test(c.oracleText ?? '') ||
      subtypesOf(c).some((type) => ['Cat', 'Elemental', 'Nightmare', 'Dinosaur', 'Beast'].includes(type)),
  },
  keruga: { text: 'every nonland card must have mana value 3 or more', allows: (c) => !isNonland(c) || (c.manaValue === undefined ? undefined : c.manaValue >= 3) },
  lurrus: { text: 'every permanent card must have mana value 2 or less', allows: (c) => !isPermanent(c) || (manaValueOf(c) === undefined ? undefined : manaValueOf(c)! <= 2) },
  obosh: { text: 'every nonland card must have an odd mana value', allows: (c) => !isNonland(c) || (c.manaValue === undefined ? undefined : c.manaValue % 2 === 1) },
};

const nameKey = (card: CardInfo) => card.name.split(/[\s,]/)[0]!.toLowerCase();

/** Whether a card has the Companion ability. */
export function isCompanion(card: Pick<CardInfo, 'oracleText'>): boolean {
  return /^Companion\s*[—–-]/im.test(card.oracleText ?? '');
}

/**
 * Whether `companion` is a legal companion for a Commander deck. `deck` is the starting deck, the commanders
 * included (the condition is checked before the commanders are set aside); `commanders` are checked for color
 * identity, because a companion has to fit inside it. A companion is kept outside the 100 cards.
 */
export function companionCheck(companion: CardInfo, commanders: readonly CardInfo[], deck: readonly CardInfo[]): CompanionCheck {
  const problems: string[] = [];
  let unchecked: string | undefined;
  if (!isCompanion(companion)) {
    return { problems: ['Doesn’t have the Companion ability'] };
  }
  const key = nameKey(companion);
  if (key === 'yorion') {
    problems.push('Yorion needs a deck 20 cards over the minimum, which a 100-card Commander deck can’t be');
  } else if (conditions[key]) {
    const { text, allows } = conditions[key]!;
    const failing = deck.filter((card) => allows(card, deck) === false).map((card) => card.name);
    if (failing.length) problems.push(`Deck doesn’t meet ${companion.name}’s condition (${text}): ${[...new Set(failing)].slice(0, 3).join(', ')}${new Set(failing).size > 3 ? ' and more' : ''}`);
    if (deck.some((card) => allows(card, deck) === undefined)) unchecked = 'Some cards’ data isn’t loaded yet, so the deck condition couldn’t be fully checked';
  } else if (key === 'lutri') {
    const names = deck.filter(isNonland).map((card) => card.name);
    const repeated = names.filter((name, index) => names.indexOf(name) !== index);
    if (repeated.length) problems.push(`Deck doesn’t meet ${companion.name}’s condition (each nonland card must have a different name): ${[...new Set(repeated)].slice(0, 3).join(', ')}`);
  } else if (key === 'umori') {
    const nonland = deck.filter(isNonland);
    const shared = nonland.length ? typesOf(nonland[0]!).filter((type) => nonland.every((card) => typesOf(card).includes(type))) : [];
    if (nonland.length && shared.length === 0) problems.push(`Deck doesn’t meet ${companion.name}’s condition (each nonland card must share a card type)`);
  } else {
    unchecked = `Couldn’t check ${companion.name}’s deck condition; read its rules text`;
  }
  if (commanders.length > 0) {
    const allowed = new Set(commanders.flatMap((card) => card.colorIdentity ?? []));
    if (commanders.every((card) => card.colorIdentity !== undefined) && (companion.colorIdentity ?? []).some((color) => !allowed.has(color))) {
      problems.push('Color identity isn’t within the commander’s');
    }
  }
  return { problems, ...(unchecked ? { unchecked } : {}) };
}


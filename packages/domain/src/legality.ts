/**
 * Commander legality and copy-limit warnings, following docs/stats.md.
 * Ported from the plugin's commander-legality.ts. Warnings never block anything.
 */
import type { CardInfo, DeckCard } from './cards';

const writtenLimits = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

/**
 * How many copies of a card a Commander deck may hold: unlimited for basic lands
 * and "A deck can have any number of cards named …", the stated number for
 * "A deck can have up to seven cards named …", otherwise 1.
 */
export function copyLimit(card: CardInfo): number {
  const types = card.typeLine?.split(/[—–]/, 1)[0]?.trim().split(/\s+/) ?? [];
  if (types.includes('Basic') && types.includes('Land')) return Infinity;
  for (const line of card.oracleText?.split(/\r?\n/) ?? []) {
    const rule = /^A deck can have (any number of|up to ([\w]+)) cards? named (.+)\.$/i.exec(line.trim());
    if (!rule || !card.name.split(' // ').some((name) => name.toLowerCase() === rule[3]?.toLowerCase())) continue;
    if (!rule[2]) return Infinity;
    const limit = /^\d+$/.test(rule[2]) ? Number(rule[2]) : writtenLimits.indexOf(rule[2].toLowerCase());
    if (Number.isSafeInteger(limit) && limit > 0) return limit;
  }
  return 1;
}

/**
 * Warnings for cards that are banned, not legal in Commander, or over their copy limit.
 * Copies are grouped by Oracle ID (falling back to name), so different printings count together.
 * Only the main section is checked; maybeboard and tokens are ignored.
 */
export function commanderWarnings<T extends DeckCard>(cards: readonly T[]): Map<T, string> {
  const entries = cards.filter((card) => card.section === 'main');
  const oracleByName = new Map(
    entries.flatMap(({ card }) => (card.oracleId ? [[card.name.toLowerCase(), card.oracleId] as const] : [])),
  );
  const key = (card: CardInfo) => card.oracleId ?? oracleByName.get(card.name.toLowerCase()) ?? card.name.toLowerCase();
  const quantities = new Map<string, number>();
  const limits = new Map<string, number>();
  for (const { card, quantity } of entries) {
    const id = key(card);
    quantities.set(id, (quantities.get(id) ?? 0) + quantity);
    limits.set(id, Math.max(limits.get(id) ?? 1, copyLimit(card)));
  }
  const warnings = new Map<T, string>();
  for (const entry of entries) {
    const { card } = entry;
    const reasons: string[] = [];
    if (card.commanderLegality === 'banned') reasons.push('Banned in Commander');
    if (card.commanderLegality === 'not_legal') reasons.push('Not legal in Commander');
    const id = key(card);
    const quantity = quantities.get(id) ?? 0;
    const limit = limits.get(id) ?? 1;
    if (quantity > limit) reasons.push(`Commander copy limit exceeded (${quantity}/${limit})`);
    if (reasons.length) warnings.set(entry, reasons.join(' · '));
  }
  return warnings;
}

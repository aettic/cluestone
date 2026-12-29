/**
 * Commander legality and copy-limit warnings, following docs/stats.md.
 * Ported from the plugin's commander-legality.ts. Warnings never block anything.
 */
import { type CardInfo, type DeckCard, canBeCommander } from './cards';
import { pairingProblem } from './partners';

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
 * Warnings for cards that aren't explicitly legal in Commander (banned, not legal, restricted), are
 * over their copy limit, or are a wrong commander (not one that can lead a deck, more than two, or a second one that doesn't pair with the first).
 * A card being a Game Changer is not a warning. Unknown legality (not loaded yet) isn't either.
 * Copies are grouped by Oracle ID (falling back to name), so different printings count together.
 * Only the main section is checked; maybeboard and tokens are ignored.
 */
export function commanderWarnings<T extends DeckCard>(cards: readonly T[], primary?: T): Map<T, string> {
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
  const commanders = entries.filter((entry) => entry.commander);
  const commanderCount = commanders.length;
  // With two commanders that pair, the one that isn't the primary is the second, and carries any pairing note.
  const lead = commanders.find((entry) => entry === primary) ?? commanders[0];
  const warnings = new Map<T, string>();
  for (const entry of entries) {
    const { card } = entry;
    const reasons: string[] = [];
    if (card.commanderLegality === 'banned') reasons.push('Banned in Commander');
    if (card.commanderLegality === 'not_legal') reasons.push('Not legal in Commander');
    if (card.commanderLegality === 'restricted') reasons.push('Restricted in Commander');
    if (entry.commander) {
      if (commanderCount > 2) reasons.push(`Too many commanders (${commanderCount})`);
      if (card.typeLine && !canBeCommander(card)) reasons.push('Can’t be a commander');
      else if (commanderCount === 2 && lead && entry !== lead && lead.card.typeLine && canBeCommander(lead.card) && card.typeLine) {
        const problem = pairingProblem(lead.card, card);
        if (problem) reasons.push(problem);
      }
    }
    const id = key(card);
    const quantity = quantities.get(id) ?? 0;
    const limit = limits.get(id) ?? 1;
    if (quantity > limit) reasons.push(`Commander copy limit exceeded (${quantity}/${limit})`);
    if (reasons.length) warnings.set(entry, reasons.join(' · '));
  }
  return warnings;
}

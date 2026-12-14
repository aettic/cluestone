/**
 * The home page's Card spotlight: a random card from your decks. Basic lands
 * and the staples nearly every deck runs are left out, since they say little
 * about a deck (as in the plugin).
 */
const staples = new Set(['sol ring', 'arcane signet', 'path of ancestry', 'exotic orchard']);

const basicNames = /^(?:snow-covered )?(?:plains|island|swamp|mountain|forest)$|^wastes$/;

/** Whether a card can be shown in the spotlight. */
export function isSpotlightCard(card: { name: string; typeLine?: string | null }): boolean {
  const name = card.name.trim().toLowerCase();
  if (staples.has(name) || basicNames.test(name)) return false;
  return !/\bBasic\b.*\bLand\b/.test(card.typeLine ?? '');
}

/** A random index into a list of `count`, other than `previous` when there's a choice. */
export function pickSpotlight(count: number, previous: number | undefined, random: () => number = Math.random): number {
  if (count <= 0) return -1;
  const skip = previous !== undefined && previous >= 0 && previous < count && count > 1;
  let index = Math.floor(random() * (count - Number(skip)));
  if (skip && index >= previous) index++;
  return index;
}

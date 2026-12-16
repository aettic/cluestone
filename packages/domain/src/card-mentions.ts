/**
 * Finding card names in a player's own notes (a card's note, a game's notes), so they
 * can show as links to those cards. The note itself stays plain text: names are found
 * when it's shown, so links follow the deck's list as it changes.
 */

/** A card that can be mentioned: its key (an entry id, say) and its name. */
export interface MentionableCard {
  key: string;
  name: string;
}

/** A run of a note's text, and the card it names, if it names one. */
export interface NotePart {
  text: string;
  key?: string;
}

/** Names shorter than this aren't linked, so a stray word doesn't turn into a link. */
const shortestName = 3;

const isWordChar = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);

/**
 * Splits a note into plain text and card mentions. A mention is a card's full name, or
 * one face's name for a double-faced or split card ("Tarrian's Journal" for "Tarrian's
 * Journal // The Tomb of Aclazotz"), in any letter case, standing as whole words. Where
 * names overlap, the longest wins ("Sol Ring" over "Ring", say).
 */
export function findCardMentions(text: string, cards: readonly MentionableCard[]): NotePart[] {
  const names = new Map<string, string>();
  for (const card of cards) {
    for (const name of [card.name, ...card.name.split(' // ')]) {
      const trimmed = name.trim();
      if (trimmed.length >= shortestName && !names.has(trimmed.toLowerCase())) names.set(trimmed.toLowerCase(), card.key);
    }
  }
  const byLength = [...names.keys()].sort((a, b) => b.length - a.length);
  const lower = text.toLowerCase();
  const parts: NotePart[] = [];
  let plainFrom = 0;
  let at = 0;
  while (at < text.length) {
    const found = isWordChar(lower[at - 1])
      ? undefined
      : byLength.find((name) => lower.startsWith(name, at) && !isWordChar(lower[at + name.length]));
    if (!found) {
      at += 1;
      continue;
    }
    if (at > plainFrom) parts.push({ text: text.slice(plainFrom, at) });
    parts.push({ text: text.slice(at, at + found.length), key: names.get(found)! });
    at += found.length;
    plainFrom = at;
  }
  if (plainFrom < text.length) parts.push({ text: text.slice(plainFrom) });
  return parts;
}

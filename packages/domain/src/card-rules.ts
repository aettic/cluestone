/** One face of a card's rules text, split out for showing like a card. */
export interface CardRulesFace {
  name: string;
  /** The face's mana cost in Scryfall's braces, such as {2}{B}{B}; empty for lands. */
  cost: string;
  type: string;
  /** Each ability or paragraph, symbols left in braces. */
  rules: string[];
  /** Power/toughness, "Loyalty: 4" or "Defense: 5". */
  stats?: string;
}

const statsLine = /^(?:[\d*+−-]+\s*\/\s*[\d*+−-]+|(?:Loyalty|Defense):\s*\S+)$/;

/**
 * Splits the Oracle text Cluestone caches (each face as "Name {cost}", type
 * line, rules, then stats; faces apart by a blank line) back into faces.
 */
export function parseCardRules(text: string | undefined, cardName: string): CardRulesFace[] {
  if (!text?.trim()) return [];
  const names = cardName.split(' // ');
  return text
    .trim()
    .split(/\r?\n\s*\r?\n/)
    .map((block, index) => {
      const [title = '', type = '', ...rules] = block.split(/\r?\n/).map((line) => line.trim());
      const name = names.find((candidate) => title === candidate || title.startsWith(`${candidate} {`)) ?? names[index] ?? title;
      const cost = title.startsWith(name) ? title.slice(name.length).trim() : '';
      const last = rules[rules.length - 1];
      const stats = last && statsLine.test(last) ? rules.pop() : undefined;
      return { name, cost, type, rules: rules.filter(Boolean), stats };
    });
}

/** A run of text or one symbol such as {T} or {W/U}, for showing symbols as pictures. */
export type RulesPart = { kind: 'text'; text: string; reminder: boolean } | { kind: 'symbol'; symbol: string };

/**
 * Splits a rules line into text and {symbols}, marking reminder text (in
 * parentheses) so it can be shown in italics.
 */
export function splitRulesLine(line: string): RulesPart[] {
  const parts: RulesPart[] = [];
  for (const piece of line.split(/(\([^()]*\))/)) {
    if (!piece) continue;
    const reminder = piece.startsWith('(') && piece.endsWith(')');
    for (const bit of piece.split(/(\{[^{}]+\})/)) {
      if (!bit) continue;
      if (/^\{[^{}]+\}$/.test(bit)) parts.push({ kind: 'symbol', symbol: bit.slice(1, -1) });
      else parts.push({ kind: 'text', text: bit, reminder });
    }
  }
  return parts;
}

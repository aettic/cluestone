/**
 * Writing a deck as plain text, ported from the plugin's deck-export.ts.
 * The default line, "1x Sol Ring (c21) 263 *F*", is the one parseDeckList and
 * Moxfield read back. Card roles and statuses join once those are in the app.
 */
import { type DeckSection, type Finish, primaryCardType } from './cards';

export const exportFields = [
  { key: 'quantity', label: 'Quantity' },
  { key: 'set', label: 'Set' },
  { key: 'number', label: 'Number' },
  { key: 'finish', label: 'Foil' },
] as const;
export type ExportField = (typeof exportFields)[number]['key'];

export const exportSorts = [
  { key: 'section', label: 'Section' },
  { key: 'type', label: 'Type' },
  { key: 'manaValue', label: 'Mana value' },
  { key: 'name', label: 'Name' },
] as const;
export type ExportSort = (typeof exportSorts)[number]['key'];

export interface ExportCard {
  name: string;
  quantity: number;
  set?: string;
  collectorNumber?: string;
  finish: Finish;
  section: DeckSection;
  commander: boolean;
  typeLine?: string;
  manaValue?: number;
}

export function formatExportLine(card: ExportCard, fields: ReadonlySet<ExportField>): string {
  const parts: string[] = [];
  if (fields.has('quantity')) parts.push(`${card.quantity}x`);
  parts.push(card.name);
  if (fields.has('set') && card.set) parts.push(`(${card.set.toLowerCase()})`);
  if (fields.has('number') && card.collectorNumber) parts.push(card.collectorNumber);
  if (fields.has('finish') && card.finish !== 'nonfoil') parts.push(card.finish === 'etched' ? '*E*' : '*F*');
  return parts.join(' ');
}

function group(card: ExportCard, sort: ExportSort): { label: string; order: number } {
  if (card.section !== 'main') return { label: card.section === 'maybeboard' ? 'Maybeboard' : 'Tokens', order: card.section === 'maybeboard' ? 1000 : 1001 };
  if (card.commander) return { label: 'Commander', order: -1 };
  switch (sort) {
    case 'section':
      return { label: 'Deck', order: 0 };
    case 'type':
      return { label: primaryCardType(card.typeLine), order: 0 };
    case 'manaValue':
      return { label: `Mana value ${card.manaValue ?? '?'}`, order: card.manaValue ?? 999 };
    case 'name': {
      const initial = card.name.normalize('NFD').trim().match(/^\p{L}/u)?.[0]?.toUpperCase();
      return { label: initial ?? '#', order: initial ? 1 : 0 };
    }
  }
}

/**
 * The deck as text: commanders first, then the deck grouped by `sort`, then the
 * maybeboard and tokens, with a Markdown heading per group when `headers` is on
 * ("## Deck", and "### Artifact" for a group within it). The headings use names
 * parseDeckList understands, so the text imports back.
 */
export function exportDeckText(
  cards: readonly ExportCard[],
  options: { fields: ReadonlySet<ExportField>; sort: ExportSort; headers: boolean },
): string {
  const entries = cards.map((card) => ({ card, ...group(card, options.sort) }));
  entries.sort((a, b) => a.order - b.order || a.label.localeCompare(b.label) || a.card.name.localeCompare(b.card.name));
  const lines: string[] = [];
  const sections = ['Commander', 'Deck', 'Maybeboard', 'Tokens'];
  let current: string | undefined;
  let section: string | undefined;
  for (const { card, label } of entries) {
    if (options.headers && label !== current) {
      if (current !== undefined) lines.push('');
      if (sections.includes(label)) {
        lines.push(`## ${label}`);
        section = label;
      } else {
        // Type, mana value and name groups are subheadings under Deck. parseDeckList reads an unknown
        // "###" line as a comment, so the text still reads back into the deck.
        if (section !== 'Deck') lines.push('## Deck');
        section = 'Deck';
        lines.push(`### ${label}`);
      }
      current = label;
    }
    lines.push(formatExportLine(card, options.fields));
  }
  return lines.join('\n');
}

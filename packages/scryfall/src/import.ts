import { type ImportIssue, type ImportRow, type PrintedCard, normalizedName } from '@cluestone/domain';

import type { Scryfall } from './client';

export interface ResolvedRow {
  row: ImportRow;
  card: PrintedCard;
}

type Identifier = { set: string; collector_number: string } | { name: string };

const keyOf = (identifier: Identifier) =>
  'name' in identifier ? `name:${normalizedName(identifier.name)}` : `${identifier.set}/${identifier.collector_number.toLowerCase()}`;

const unpadded = (number: string) => number.replace(/^0+(?=\d+$)/, '');

function sameName(card: PrintedCard, name: string): boolean {
  const wanted = normalizedName(name);
  return [card.name, ...card.name.split(' // ')].some((candidate) => normalizedName(candidate) === wanted);
}

/**
 * Finds each parsed row's card on Scryfall: by set and collector number when
 * given (the exact printing), otherwise by name. Rows that can't be matched
 * come back as issues; the rest import.
 */
export async function resolveDeckList(
  scryfall: Pick<Scryfall, 'collection'>,
  rows: readonly ImportRow[],
): Promise<{ resolved: ResolvedRow[]; issues: ImportIssue[] }> {
  const found = new Map<string, PrintedCard>();
  const lookup = async (identifiers: Identifier[]) => {
    const unique = [...new Map(identifiers.map((identifier) => [keyOf(identifier), identifier])).values()];
    if (unique.length === 0) return;
    const { cards } = await scryfall.collection(unique);
    for (const card of cards) {
      found.set(keyOf({ set: card.set, collector_number: card.collectorNumber }), card);
      found.set(keyOf({ name: card.name }), card);
      // Double-faced cards are often listed by their front name.
      const front = card.name.split(' // ')[0];
      if (front && !found.has(keyOf({ name: front }))) found.set(keyOf({ name: front }), card);
    }
  };
  const printing = (row: ImportRow): Identifier | undefined =>
    row.set && row.collectorNumber ? { set: row.set, collector_number: row.collectorNumber } : undefined;

  await lookup(rows.map((row) => printing(row) ?? { name: row.name }));
  // Some sites pad collector numbers ("007"); Scryfall doesn't.
  await lookup(
    rows.flatMap((row) => {
      const id = printing(row);
      if (!id || 'name' in id || found.has(keyOf(id))) return [];
      const plain = { ...id, collector_number: unpadded(id.collector_number) };
      return plain.collector_number === id.collector_number ? [] : [plain];
    }),
  );

  const resolved: ResolvedRow[] = [];
  const issues: ImportIssue[] = [];
  for (const row of rows) {
    const id = printing(row);
    const card = id && !('name' in id)
      ? (found.get(keyOf(id)) ?? found.get(keyOf({ ...id, collector_number: unpadded(id.collector_number) })))
      : found.get(keyOf({ name: row.name }));
    if (!card) {
      issues.push({ line: row.line, text: row.text, message: id ? 'Couldn’t find that set and collector number on Scryfall.' : 'Couldn’t find a card with that name.' });
    } else if (!sameName(card, row.name)) {
      issues.push({ line: row.line, text: row.text, message: `That printing is “${card.name}”. Check the name, set and collector number.` });
    } else {
      const finish = card.finishes.includes(row.finish) ? row.finish : (card.finishes[0] ?? 'nonfoil');
      resolved.push({ row: { ...row, finish }, card });
    }
  }
  return { resolved, issues };
}

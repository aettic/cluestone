import { type PrintedCard, parseDeckList } from '@cluestone/domain';
import { describe, expect, it } from 'vitest';

import { resolveDeckList } from '../src';

function card(name: string, set: string, collectorNumber: string): PrintedCard {
  return { id: `${set}-${collectorNumber}`, oracleId: name, name, colors: [], colorIdentity: [], gameChanger: false, set, collectorNumber, language: 'en', finishes: ['nonfoil', 'foil'], promoTypes: [], images: [] };
}

const catalog = [card('Sol Ring', 'c21', '263'), card('Arcane Signet', 'cmr', '297'), card('Delver of Secrets // Insectile Aberration', 'isd', '51'), card('Island', 'unf', '7')];

const scryfall = {
  requests: [] as unknown[][],
  async collection(identifiers: readonly unknown[]) {
    this.requests.push([...identifiers]);
    const cards = catalog.filter((candidate) =>
      identifiers.some((id) => {
        const value = id as { name?: string; set?: string; collector_number?: string };
        return value.name
          ? candidate.name.toLowerCase().startsWith(value.name.toLowerCase())
          : candidate.set === value.set && candidate.collectorNumber === value.collector_number;
      }),
    );
    return { cards, notFound: [] };
  },
};

describe('resolveDeckList', () => {
  it('matches printings and names, and reports the rest', async () => {
    const { rows } = parseDeckList(
      ['1x Sol Ring (c21) 263 *E*', '1 Arcane Signet', '1 Delver of Secrets', '2 Island (unf) 007', '1 Sol Ring (cmr) 297', '1 Nonexistent Card'].join('\n'),
    );
    const { resolved, issues } = await resolveDeckList(scryfall, rows);
    expect(resolved.map(({ row, card }) => [card.id, row.quantity, row.finish])).toEqual([
      ['c21-263', 1, 'nonfoil'],
      ['cmr-297', 1, 'nonfoil'],
      ['isd-51', 1, 'nonfoil'],
      ['unf-7', 2, 'nonfoil'],
    ]);
    expect(issues.map((issue) => [issue.line, issue.message.slice(0, 20)])).toEqual([
      [5, 'That printing is “Ar'],
      [6, 'Couldn’t find a card'],
    ]);
  });
});

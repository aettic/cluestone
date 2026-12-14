import { describe, expect, it } from 'vitest';

import { deckColorCounts, gameRecord, normalizeTag, seatOutcome, topDeckTags, winRate } from '../src';

describe('collection statistics', () => {
  const decks = [
    { colorIdentity: ['B', 'R'], tags: ['Aristocrats', 'token_ fun'] },
    { colorIdentity: ['W', 'B'], tags: ['aristocrats', 'Aristocrats'] },
    { colorIdentity: ['G'], tags: ['Token fun'], status: 'archived' },
    { colorIdentity: [], tags: ['Artifacts'] },
  ];

  it('counts each non-archived deck once per color', () => {
    expect(deckColorCounts(decks)).toEqual({ W: 1, U: 0, B: 2, R: 1, G: 0 });
  });

  it('normalizes tags', () => {
    expect(normalizeTag(' Token__ Fun ')).toBe('token fun');
  });

  it('ranks tags once per deck by count then name', () => {
    expect(topDeckTags(decks)).toEqual([
      { label: 'Aristocrats', count: 2 },
      { label: 'Artifacts', count: 1 },
      { label: 'token fun', count: 1 },
    ]);
    expect(topDeckTags(decks, 1)).toHaveLength(1);
  });
});

describe('game record', () => {
  it('counts wins, losses and other results', () => {
    expect(gameRecord(['win', 'loss', 'loss', 'other'])).toEqual({ played: 4, wins: 1, losses: 2, other: 1 });
  });

  it('computes win rate from wins and losses only, as a whole percent', () => {
    expect(winRate({ wins: 1, losses: 2 })).toBe(33);
    expect(winRate({ wins: 2, losses: 1 })).toBe(67);
    expect(winRate({ wins: 0, losses: 0 })).toBeUndefined();
  });

  it('treats every seat but the winner as a loss, and other endings as other', () => {
    expect(seatOutcome({ status: 'completed', winnerSeat: 2 }, 2)).toBe('win');
    expect(seatOutcome({ status: 'completed', winnerSeat: 2 }, 0)).toBe('loss');
    expect(seatOutcome({ status: 'drawn' }, 0)).toBe('other');
    expect(seatOutcome({ status: 'abandoned', winnerSeat: null }, 0)).toBe('other');
    expect(seatOutcome({ status: 'in_progress' }, 0)).toBe('other');
    // A loss imported without its winner.
    expect(seatOutcome({ status: 'completed', winnerSeat: null }, 0)).toBe('loss');
  });
});

import { describe, expect, it } from 'vitest';

import { formatPrice, priceOf, pricesAreStale, readPrices, totalPrice } from '../src';

const prices = readPrices({ usd: '1.50', usd_foil: '4.00', usd_etched: null, eur: '1.25', eur_foil: null });

describe('card prices', () => {
  it('reads Scryfall price strings and drops missing ones', () => {
    expect(prices).toMatchObject({ usd: 1.5, usdFoil: 4, eur: 1.25 });
    expect(prices?.usdEtched).toBeUndefined();
    expect(readPrices({ usd: null })).toBeUndefined();
    expect(readPrices(undefined)).toBeUndefined();
  });

  it('picks the price for the finish and currency', () => {
    expect(priceOf({ prices }, 'nonfoil', 'usd')).toBe(1.5);
    expect(priceOf({ prices }, 'foil', 'usd')).toBe(4);
    expect(priceOf({ prices }, 'etched', 'usd')).toBeUndefined();
    expect(priceOf({ prices }, 'nonfoil', 'eur')).toBe(1.25);
    expect(priceOf({ prices }, 'foil', 'eur')).toBeUndefined();
  });

  it('adds up copies and counts unpriced cards', () => {
    const entries = [
      { quantity: 2, finish: 'nonfoil' as const, card: { prices } },
      { quantity: 1, finish: 'foil' as const, card: { prices } },
      { quantity: 1, finish: 'etched' as const, card: { prices } },
      { quantity: 1, finish: 'nonfoil' as const },
    ];
    expect(totalPrice(entries, 'usd')).toEqual({ total: 7, unpriced: 2 });
  });

  it('formats and ages prices', () => {
    expect(formatPrice(12.5, 'usd')).toBe('$12.50');
    expect(formatPrice(3, 'eur')).toBe('€3.00');
    const now = new Date('2026-12-30T12:00:00Z');
    expect(pricesAreStale(undefined, now)).toBe(true);
    expect(pricesAreStale('2026-12-30T00:00:00Z', now)).toBe(false);
    expect(pricesAreStale('2026-12-28T00:00:00Z', now)).toBe(true);
  });
});

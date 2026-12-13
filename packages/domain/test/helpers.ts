import type { CardInfo, DeckCard } from '../src';

export function card(info: Partial<CardInfo> & { name?: string }, extra: Partial<DeckCard> = {}): DeckCard {
  return {
    card: { name: info.name ?? 'Test Card', ...info },
    quantity: 1,
    section: 'main',
    commander: false,
    ...extra,
  };
}

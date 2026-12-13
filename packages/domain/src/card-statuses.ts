/** Built-in card statuses, from the plugin's card-status.ts. Players can add custom ones. */
export const cardStatuses = [
  { id: 'owned', label: 'Owned' },
  { id: 'proxy', label: 'Proxy' },
  { id: 'missing', label: 'Missing' },
  { id: 'ordered', label: 'Ordered' },
  { id: 'contender', label: 'Contender' },
  { id: 'possible-cut', label: 'Possible cut' },
] as const;
export type BuiltInCardStatus = (typeof cardStatuses)[number]['id'];

/** Shown alongside statuses but set by Scryfall, not the player. */
export const gameChangerStatus = { id: 'game-changer', label: 'Game Changer' } as const;

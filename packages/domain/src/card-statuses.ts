/** Built-in card statuses, from the plugin's card-status.ts. Players can add custom ones. */
// Each has the plugin's color and Lucide icon name.
export const cardStatusDefaults = [
  { id: 'owned', label: 'Owned', color: '#388456', icon: 'check' },
  { id: 'proxy', label: 'Proxy', color: '#d78332', icon: 'copy' },
  { id: 'missing', label: 'Missing', color: '#bf5c70', icon: 'ban' },
  { id: 'ordered', label: 'Ordered', color: '#258495', icon: 'truck' },
  { id: 'contender', label: 'Contender', color: '#8058b0', icon: 'star' },
  { id: 'possible-cut', label: 'Possible cut', color: '#942a36', icon: 'scissors' },
] as const;
export type BuiltInCardStatus = (typeof cardStatusDefaults)[number]['id'];
/** The defaults as shipped; the app applies the player's changes to them (see packages/db card-statuses). */
export const cardStatuses = cardStatusDefaults;

/** Shown alongside statuses but set by Scryfall, not the player. */
export const gameChangerStatus = { id: 'game-changer', label: 'Game Changer', color: '#dfb52a', icon: 'zap' } as const;

/** The status a typed or imported label means: a built-in one by its label or id (any case), else a custom status. */
export function statusIdFor(label: string): string {
  const key = label.trim().toLowerCase();
  return cardStatuses.find((status) => status.label.toLowerCase() === key || status.id === key)?.id ?? label.trim();
}

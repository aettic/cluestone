/**
 * Card roles (ramp, draw, removal …), following docs/stats.md.
 * Ported from the plugin's card-roles.ts. The plugin's download-and-cache class
 * depended on the Obsidian vault; that part moves to the scryfall package later.
 * The pure lookup and editing rules live here.
 */
import { type DeckCard, mainCards } from './cards';

/** Default roles, from Scryfall Tagger. */
export const cardRoles = [
  { id: 'ramp', label: 'Ramp' },
  { id: 'draw', label: 'Draw' },
  { id: 'removal', label: 'Removal' },
  { id: 'board-wipe', label: 'Board wipes' },
  { id: 'recursion', label: 'Recursion' },
  { id: 'protection', label: 'Protection' },
] as const;
export type CardRole = (typeof cardRoles)[number]['id'];

/** Card names per default role, as downloaded from Scryfall Tagger. */
/** Keyed by role id: the defaults, and `otag:…` for Scryfall tags the player added. */
export type CardRoleLists = Record<string, readonly string[]>;

function cardKey(name: string): string {
  return name.normalize('NFC').trim().toLowerCase();
}

function roleKey(label: string): string {
  return cardKey(label).replace(/[-\s]+/g, ' ');
}

/** Looks up a card's default roles by name. */
export class CardRoleIndex {
  private byName = new Map<string, string[]>();

  constructor(lists: CardRoleLists) {
    for (const [id, names] of Object.entries(lists)) {
      for (const name of new Set(names.map(cardKey))) {
        const roles = this.byName.get(name) ?? [];
        roles.push(id);
        this.byName.set(name, roles);
      }
    }
  }

  rolesFor(name: string): readonly string[] {
    return this.byName.get(cardKey(name)) ?? [];
  }
}

/**
 * Turns a role label into its id. Labels that match a default role (by id or
 * label, ignoring case, spaces and hyphens) become that role; anything else
 * becomes `custom:<normalized label>`.
 */
export function roleId(label: string): string {
  const key = roleKey(label);
  const builtIn = cardRoles.find((role) => roleKey(role.label) === key || roleKey(role.id) === key);
  return builtIn ? builtIn.id : `custom:${key}`;
}

/** What the player changed about the default roles, by id, and the custom roles they made. */
export interface RoleSettings {
  /** A new label for a default role, or `deleted` to take it off the list. */
  changes?: Readonly<Record<string, { label?: string; deleted?: boolean }>>;
  /** Scryfall oracle tags the player turned into roles, by role id (`otag:…`). */
  tags?: readonly { id: string; label: string; slug: string }[];
  /** Labels of custom roles the player keeps even when no card has them. */
  custom?: readonly string[];
}

/** Every role id used by these cards, with a label to show: the defaults first, then custom roles. */
export function roleDefinitions(cards: readonly Pick<DeckCard, 'addedRoles'>[], settings: RoleSettings = {}): Map<string, string> {
  const labels = new Map<string, string>();
  for (const { id, label } of cardRoles) {
    const change = settings.changes?.[id];
    if (!change?.deleted) labels.set(id, change?.label ?? label);
  }
  for (const tag of settings.tags ?? []) {
    const change = settings.changes?.[tag.id];
    if (!change?.deleted) labels.set(tag.id, change?.label ?? tag.label);
  }
  const add = (label: string) => {
    const id = roleId(label);
    if (!labels.has(id) && !settings.changes?.[id]?.deleted) labels.set(id, label);
  };
  for (const label of settings.custom ?? []) add(label);
  for (const card of cards) for (const label of card.addedRoles ?? []) add(label);
  return labels;
}

/** A card's roles: its default roles, minus the ones removed, plus custom ones. */
export function rolesForCard(card: Pick<DeckCard, 'card' | 'addedRoles' | 'removedRoles'>, index?: CardRoleIndex): Set<string> {
  return new Set([
    ...(index?.rolesFor(card.card.name) ?? []).filter((role) => !card.removedRoles?.includes(role)),
    ...(card.addedRoles ?? []).map(roleId),
  ]);
}

/** Copies per role in the main section. A card can count toward several roles. */
export function roleCounts(cards: readonly DeckCard[], index?: CardRoleIndex): Map<string, number> {
  const counts = new Map<string, number>();
  for (const card of mainCards(cards)) {
    for (const role of rolesForCard(card, index)) counts.set(role, (counts.get(role) ?? 0) + card.quantity);
  }
  return counts;
}

export interface CardRoleEdits {
  addedRoles: string[];
  removedRoles: string[];
}

/**
 * Saves the player's role selection for one card.
 * @param selected the labels the player left selected
 * @param defaults the card's default role ids from the index
 * @param previous the card's current edits
 */
export function editCardRoles(
  selected: readonly string[],
  defaults: readonly string[],
  previous: Partial<CardRoleEdits>,
): CardRoleEdits {
  const chosen = new Map(selected.map((label) => [roleId(label), label]));
  const previousAdded = new Set((previous.addedRoles ?? []).map(roleId));
  return {
    addedRoles: [...chosen].filter(([id]) => !defaults.includes(id) || previousAdded.has(id)).map(([, label]) => label),
    removedRoles: [...new Set([...(previous.removedRoles ?? []), ...defaults])].filter((id) => !chosen.has(id)),
  };
}

/** The role ids a deck's cards have by hand (added, or removed from their defaults). Those always show in the deck. */
export function rolesUsedIn(cards: readonly Pick<DeckCard, 'addedRoles' | 'removedRoles'>[]): Set<string> {
  const used = new Set<string>();
  for (const card of cards) {
    for (const label of card.addedRoles ?? []) used.add(roleId(label));
    for (const id of card.removedRoles ?? []) used.add(id);
  }
  return used;
}

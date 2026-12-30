/**
 * Which decks a card role shows up in. Every role lives in Settings; a role marked "all decks" shows in
 * every deck, and any other role shows only in decks it was added to (kept per deck as a setting). A role
 * a card in a deck already has by hand counts as in that deck too, which the app works out from the cards.
 * Until it is changed, the six default roles are the ones for all decks.
 */
import { cardRoles } from '@cluestone/domain';

import type { SqlDatabase } from './migrate';
import { readSetting, writeSetting } from './settings';

const universalKey = 'universal-roles';
const deckPrefix = 'deck-roles:';

export interface RoleScope {
  /** Role ids shown in every deck. */
  universal: string[];
  /** Role ids added to a deck, by deck id. */
  decks: Record<string, string[]>;
}

export async function loadRoleScope(db: SqlDatabase): Promise<RoleScope> {
  const saved = await readSetting<string[] | null>(db, universalKey, null);
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM app_setting WHERE key LIKE ?', [`${deckPrefix}%`]);
  const decks: Record<string, string[]> = {};
  for (const row of rows) {
    try {
      const ids: unknown = JSON.parse(row.value);
      if (Array.isArray(ids)) decks[row.key.slice(deckPrefix.length)] = ids.filter((id): id is string => typeof id === 'string');
    } catch {
      continue;
    }
  }
  return { universal: Array.isArray(saved) ? saved : cardRoles.map((role) => role.id), decks };
}

/** Turns "all decks" on or off for a role. */
export async function setRoleUniversal(db: SqlDatabase, id: string, on: boolean): Promise<void> {
  const current = (await loadRoleScope(db)).universal.filter((other) => other !== id);
  await writeSetting(db, universalKey, on ? [...current, id] : current);
}

/** Adds a role to one deck. */
export async function addDeckRole(db: SqlDatabase, deckId: string, id: string): Promise<void> {
  const current = (await loadRoleScope(db)).decks[deckId] ?? [];
  if (!current.includes(id)) await writeSetting(db, `${deckPrefix}${deckId}`, [...current, id]);
}

/** A role changed id (a custom role renamed) or was deleted (`to` undefined): updates where it shows. */
export async function moveRoleScope(db: SqlDatabase, from: string, to: string | undefined): Promise<void> {
  if (from === to) return;
  const scope = await loadRoleScope(db);
  const swap = (ids: readonly string[]) => [...new Set(ids.flatMap((id) => (id === from ? (to === undefined ? [] : [to]) : [id])))];
  if (scope.universal.includes(from)) await writeSetting(db, universalKey, swap(scope.universal));
  for (const [deckId, ids] of Object.entries(scope.decks)) {
    if (ids.includes(from)) await writeSetting(db, `${deckPrefix}${deckId}`, swap(ids));
  }
}

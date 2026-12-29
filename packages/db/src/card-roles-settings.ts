/**
 * The player's card roles, shared by every deck like card statuses: the six defaults from Scryfall
 * Tagger (which can be renamed or deleted, kept as settings) and custom roles (kept in
 * `custom_card_role`). A card stores a default role by id, so renaming it is just a new label;
 * a custom role is stored on cards by its label, so renaming or deleting one updates the cards.
 */
import { type RoleSettings, cardRoles, roleId } from '@cluestone/domain';

import type { SqlDatabase } from './migrate';
import { readSetting, writeSetting } from './settings';

export interface CustomCardRole {
  id: string;
  label: string;
}

const defaultKey = (id: string) => `builtin-role:${id}`;

/** What the player changed about each default role, by id. */
export async function listBuiltInRoleChanges(db: SqlDatabase): Promise<Record<string, { label?: string; deleted?: boolean }>> {
  const out: Record<string, { label?: string; deleted?: boolean }> = {};
  for (const role of cardRoles) {
    const change = await readSetting<{ label?: string; deleted?: boolean } | null>(db, defaultKey(role.id), null);
    if (change) out[role.id] = change;
  }
  return out;
}

export async function listCustomRoles(db: SqlDatabase, profileId: string): Promise<CustomCardRole[]> {
  return db.getAllAsync<CustomCardRole>('SELECT id, label FROM custom_card_role WHERE profile_id = ? ORDER BY label COLLATE NOCASE', [profileId]);
}

/** Every annotation's added roles that are custom, for roles cards use but no role row exists for yet. */
async function usedCustomLabels(db: SqlDatabase): Promise<string[]> {
  const rows = await db.getAllAsync<{ added_roles: string }>("SELECT added_roles FROM deck_card_annotation WHERE added_roles <> '[]'", []);
  const labels = new Map<string, string>();
  for (const row of rows) {
    try {
      const added: unknown = JSON.parse(row.added_roles);
      if (Array.isArray(added)) for (const label of added) if (typeof label === 'string' && roleId(label).startsWith('custom:')) labels.set(roleId(label), label);
    } catch {
      continue;
    }
  }
  return [...labels.values()];
}

/** The settings roleDefinitions needs: default changes and every custom role (saved or used by a card). */
export async function loadRoleSettings(db: SqlDatabase, profileId: string): Promise<Required<RoleSettings>> {
  const [changes, custom, used] = await Promise.all([listBuiltInRoleChanges(db), listCustomRoles(db, profileId), usedCustomLabels(db)]);
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const label of [...custom.map((role) => role.label), ...used]) {
    if (seen.has(roleId(label))) continue;
    seen.add(roleId(label));
    labels.push(label);
  }
  return { changes, custom: labels };
}

/** Every role label now in use, ids included, to reject a name that another role has. */
async function takenLabels(db: SqlDatabase, profileId: string, exceptId: string): Promise<string[]> {
  const settings = await loadRoleSettings(db, profileId);
  const labels: string[] = [];
  for (const role of cardRoles) {
    const change = settings.changes[role.id];
    if (role.id !== exceptId && !change?.deleted) labels.push(change?.label ?? role.label);
  }
  for (const label of settings.custom) if (roleId(label) !== exceptId) labels.push(label);
  return labels;
}

function clean(label: string): string {
  const trimmed = label.trim();
  if (!trimmed) throw new Error('Give the role a name.');
  return trimmed;
}

/** Renames a default role. Cards keep it, since they store its id. */
export async function saveBuiltInRole(db: SqlDatabase, profileId: string, id: string, label: string): Promise<void> {
  const next = clean(label);
  if ((await takenLabels(db, profileId, id)).some((other) => roleId(other) === roleId(next))) throw new Error(`There is already a role called ${next}.`);
  await writeSetting(db, defaultKey(id), { label: next });
}

/** Deletes a default role from the list and takes it off every card that added it back. */
export async function deleteBuiltInRole(db: SqlDatabase, id: string): Promise<void> {
  await writeSetting(db, defaultKey(id), { deleted: true });
  await replaceRole(db, id, undefined);
}

/**
 * Adds a custom role, or renames one: `previousLabel` is the label cards use now. Cards with the old
 * label get the new one. Fails if another role has the name.
 */
export async function saveCustomRole(db: SqlDatabase, profileId: string, role: CustomCardRole, previousLabel?: string): Promise<void> {
  const label = clean(role.label);
  if ((await takenLabels(db, profileId, previousLabel ? roleId(previousLabel) : '')).some((other) => roleId(other) === roleId(label)))
    throw new Error(`There is already a role called ${label}.`);
  await db.runAsync(
    'INSERT INTO custom_card_role (id, profile_id, label) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET label = excluded.label',
    [role.id, profileId, label],
  );
  if (previousLabel && previousLabel !== label) await replaceRole(db, roleId(previousLabel), label);
}

/** Deletes a custom role and takes it off every card that has it. */
export async function deleteCustomRole(db: SqlDatabase, id: string | undefined, label: string): Promise<void> {
  if (id) await db.runAsync('DELETE FROM custom_card_role WHERE id = ?', [id]);
  await replaceRole(db, roleId(label), undefined);
}

/** Renames a role on every card annotation that added it, or removes it when `next` is undefined. */
async function replaceRole(db: SqlDatabase, fromId: string, next: string | undefined): Promise<void> {
  const rows = await db.getAllAsync<{ id: string; added_roles: string }>("SELECT id, added_roles FROM deck_card_annotation WHERE added_roles <> '[]'", []);
  for (const row of rows) {
    let added: unknown;
    try {
      added = JSON.parse(row.added_roles);
    } catch {
      continue;
    }
    if (!Array.isArray(added) || !added.some((label) => typeof label === 'string' && roleId(label) === fromId)) continue;
    const updated: string[] = [];
    for (const label of added as string[]) {
      const replacement = roleId(label) === fromId ? next : label;
      if (replacement !== undefined && !updated.some((other) => roleId(other) === roleId(replacement))) updated.push(replacement);
    }
    await db.runAsync('UPDATE deck_card_annotation SET added_roles = ? WHERE id = ?', [JSON.stringify(updated), row.id]);
  }
}

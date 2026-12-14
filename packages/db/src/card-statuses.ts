/**
 * Your custom card statuses (database/player.md): a label, a color and a
 * Lucide icon. They belong to your profile, so every deck shares them. A
 * card's annotation stores a status by its label, so renaming or deleting one
 * here updates the cards that have it, in every deck.
 */
import type { SqlDatabase } from './migrate';

export interface CustomCardStatus {
  id: string;
  label: string;
  /** A Lucide icon name in kebab case, such as `shield-x`; null for the default tag. */
  icon: string | null;
  /** A #rrggbb color; null for the default grey. */
  color: string | null;
}

export async function listCustomStatuses(db: SqlDatabase, profileId: string): Promise<CustomCardStatus[]> {
  return db.getAllAsync<CustomCardStatus>(
    'SELECT id, label, icon, color FROM custom_card_status WHERE profile_id = ? ORDER BY label COLLATE NOCASE',
    [profileId],
  );
}

/**
 * Adds a custom status or changes one. When its label changes, cards with the
 * old label get the new one. Fails if another custom status has the label.
 */
export async function saveCustomStatus(
  db: SqlDatabase,
  profileId: string,
  status: CustomCardStatus,
  /** For a status that cards already use but that had no color or icon saved yet: the label they use. */
  previousLabel?: string,
): Promise<void> {
  const label = status.label.trim();
  if (!label) throw new Error('Give the status a name.');
  const clash = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM custom_card_status WHERE profile_id = ? AND lower(label) = lower(?) AND id <> ?',
    [profileId, label, status.id],
  );
  if (clash) throw new Error(`There is already a status called ${label}.`);
  const previous = await db.getFirstAsync<{ label: string }>('SELECT label FROM custom_card_status WHERE id = ?', [status.id]);
  await db.runAsync(
    `INSERT INTO custom_card_status (id, profile_id, label, icon, color) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET label = excluded.label, icon = excluded.icon, color = excluded.color`,
    [status.id, profileId, label, status.icon, status.color],
  );
  const from = previous?.label ?? previousLabel;
  if (from && from !== label) await replaceStatus(db, from, label);
}

/** Deletes a custom status and takes it off every card that has it. */
export async function deleteCustomStatus(db: SqlDatabase, id: string, label: string): Promise<void> {
  await db.runAsync('DELETE FROM custom_card_status WHERE id = ?', [id]);
  await replaceStatus(db, label, undefined);
}

/** Renames a status on every card annotation, or removes it when `next` is undefined. */
async function replaceStatus(db: SqlDatabase, from: string, next: string | undefined): Promise<void> {
  const rows = await db.getAllAsync<{ id: string; statuses: string }>(
    'SELECT id, statuses FROM deck_card_annotation WHERE statuses LIKE ?',
    [`%${JSON.stringify(from).slice(1, -1)}%`],
  );
  for (const row of rows) {
    let statuses: unknown;
    try {
      statuses = JSON.parse(row.statuses);
    } catch {
      continue;
    }
    if (!Array.isArray(statuses) || !statuses.includes(from)) continue;
    const updated = [
      ...new Set(statuses.flatMap((status) => (status === from ? (next === undefined ? [] : [next]) : [status]))),
    ];
    await db.runAsync('UPDATE deck_card_annotation SET statuses = ? WHERE id = ?', [JSON.stringify(updated), row.id]);
  }
}

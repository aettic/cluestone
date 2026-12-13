/**
 * The player's notes on a card in a deck: its statuses (owned, proxy …) and
 * role edits. Kept per deck and Oracle card, so they survive printing swaps,
 * moves to the maybeboard and new revisions.
 */
import type { SqlDatabase } from './migrate';

export interface CardAnnotation {
  statuses: string[];
  addedRoles: string[];
  removedRoles: string[];
  note?: string;
}

interface AnnotationRow {
  oracle_id: string;
  statuses: string;
  added_roles: string;
  removed_roles: string;
  note: string | null;
}

function strings(json: string): string[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

/** Every annotation for a deck, by Oracle id. */
export async function listAnnotations(db: SqlDatabase, deckId: string): Promise<Map<string, CardAnnotation>> {
  const rows = await db.getAllAsync<AnnotationRow>(
    'SELECT oracle_id, statuses, added_roles, removed_roles, note FROM deck_card_annotation WHERE deck_id = ?',
    [deckId],
  );
  return new Map(
    rows.map((row) => [
      row.oracle_id,
      {
        statuses: strings(row.statuses),
        addedRoles: strings(row.added_roles),
        removedRoles: strings(row.removed_roles),
        ...(row.note ? { note: row.note } : {}),
      },
    ]),
  );
}

const unique = (values: readonly string[]) => [...new Set(values.map((value) => value.trim()).filter(Boolean))];

/** Saves changes to one card's annotation, creating it if needed. */
export async function saveAnnotation(
  db: SqlDatabase,
  deckId: string,
  oracleId: string,
  changes: Partial<CardAnnotation>,
  newId: () => string,
): Promise<void> {
  const current = (await listAnnotations(db, deckId)).get(oracleId) ?? { statuses: [], addedRoles: [], removedRoles: [] };
  const next = { ...current, ...changes };
  await db.runAsync(
    `INSERT INTO deck_card_annotation (id, deck_id, oracle_id, statuses, added_roles, removed_roles, note)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (deck_id, oracle_id) DO UPDATE SET
       statuses = excluded.statuses, added_roles = excluded.added_roles,
       removed_roles = excluded.removed_roles, note = excluded.note`,
    [
      newId(),
      deckId,
      oracleId,
      JSON.stringify(unique(next.statuses)),
      JSON.stringify(unique(next.addedRoles)),
      JSON.stringify(unique(next.removedRoles)),
      next.note?.trim() || null,
    ],
  );
}

/** The cached Scryfall Tagger role lists, or undefined if none are saved yet. */
export async function loadRoleLists(db: SqlDatabase): Promise<{ lists: Record<string, string[]>; updatedAt: string } | undefined> {
  const rows = await db.getAllAsync<{ id: string; names: string; updated_at: string }>('SELECT id, names, updated_at FROM card_role_list', []);
  if (rows.length === 0) return undefined;
  return {
    lists: Object.fromEntries(rows.map((row) => [row.id, strings(row.names)])),
    updatedAt: rows.map((row) => row.updated_at).sort()[0] ?? '',
  };
}

export async function saveRoleLists(db: SqlDatabase, lists: Record<string, readonly string[]>, now: string): Promise<void> {
  await db.execAsync('BEGIN');
  try {
    for (const [role, names] of Object.entries(lists)) {
      await db.runAsync(
        'INSERT INTO card_role_list (id, names, updated_at) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET names = excluded.names, updated_at = excluded.updated_at',
        [role, JSON.stringify(names), now],
      );
    }
    await db.execAsync('COMMIT');
  } catch (error) {
    await db.execAsync('ROLLBACK');
    throw error;
  }
}

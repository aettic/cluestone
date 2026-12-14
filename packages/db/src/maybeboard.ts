/**
 * A deck's maybeboard categories: groups the player makes for cards they're
 * considering. Cards start out uncategorized; which category a card is in is
 * kept per deck and Oracle card, so it survives printing swaps, moves to the
 * deck and back, and new revisions.
 */
import type { SqlDatabase } from './migrate';

export interface MaybeboardCategory {
  id: string;
  name: string;
}

/** Trims a category name and collapses runs of spaces. */
export function cleanCategoryName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

/** A deck's categories, in the order they were made. */
export async function listMaybeboardCategories(db: SqlDatabase, deckId: string): Promise<MaybeboardCategory[]> {
  return db.getAllAsync<MaybeboardCategory>(
    'SELECT id, name FROM deck_maybeboard_category WHERE deck_id = ? ORDER BY position, id',
    [deckId],
  );
}

/**
 * Adds a category at the end. A name the deck already has (ignoring case)
 * gives back that category instead of making a second one.
 */
export async function addMaybeboardCategory(
  db: SqlDatabase,
  deckId: string,
  name: string,
  newId: () => string,
): Promise<MaybeboardCategory> {
  const clean = cleanCategoryName(name);
  if (!clean) throw new Error('A category needs a name.');
  const existing = (await listMaybeboardCategories(db, deckId)).find((category) => category.name.toLowerCase() === clean.toLowerCase());
  if (existing) return existing;
  const row = await db.getFirstAsync<{ next: number }>(
    'SELECT COALESCE(MAX(position), 0) + 1 AS next FROM deck_maybeboard_category WHERE deck_id = ?',
    [deckId],
  );
  const category = { id: newId(), name: clean };
  await db.runAsync('INSERT INTO deck_maybeboard_category (id, deck_id, name, position) VALUES (?, ?, ?, ?)', [
    category.id,
    deckId,
    clean,
    row?.next ?? 1,
  ]);
  return category;
}

/** Renames a category. Fails if another of the deck's categories already has that name. */
export async function renameMaybeboardCategory(db: SqlDatabase, deckId: string, categoryId: string, name: string): Promise<void> {
  const clean = cleanCategoryName(name);
  if (!clean) throw new Error('A category needs a name.');
  const taken = (await listMaybeboardCategories(db, deckId)).some(
    (category) => category.id !== categoryId && category.name.toLowerCase() === clean.toLowerCase(),
  );
  if (taken) throw new Error(`There’s already a category called ${clean}.`);
  await db.runAsync('UPDATE deck_maybeboard_category SET name = ? WHERE id = ? AND deck_id = ?', [clean, categoryId, deckId]);
}

/** Deletes a category. Its cards stay in the maybeboard, uncategorized. */
export async function deleteMaybeboardCategory(db: SqlDatabase, deckId: string, categoryId: string): Promise<void> {
  await db.runAsync('UPDATE deck_card_annotation SET maybeboard_category_id = NULL WHERE deck_id = ? AND maybeboard_category_id = ?', [
    deckId,
    categoryId,
  ]);
  await db.runAsync('DELETE FROM deck_maybeboard_category WHERE id = ? AND deck_id = ?', [categoryId, deckId]);
}

/** Which category each card is in, by Oracle id. Cards in no category (or a deleted one) are left out. */
export async function listMaybeboardAssignments(db: SqlDatabase, deckId: string): Promise<Map<string, string>> {
  const rows = await db.getAllAsync<{ oracle_id: string; category: string }>(
    `SELECT annotation.oracle_id, annotation.maybeboard_category_id AS category
     FROM deck_card_annotation annotation
     JOIN deck_maybeboard_category category ON category.id = annotation.maybeboard_category_id AND category.deck_id = annotation.deck_id
     WHERE annotation.deck_id = ?`,
    [deckId],
  );
  return new Map(rows.map((row) => [row.oracle_id, row.category]));
}

/** Puts cards into a category, or back into Uncategorized with null. */
export async function moveToMaybeboardCategory(
  db: SqlDatabase,
  deckId: string,
  oracleIds: readonly string[],
  categoryId: string | null,
  newId: () => string,
): Promise<void> {
  for (const oracleId of new Set(oracleIds)) {
    await db.runAsync(
      `INSERT INTO deck_card_annotation (id, deck_id, oracle_id, maybeboard_category_id) VALUES (?, ?, ?, ?)
       ON CONFLICT (deck_id, oracle_id) DO UPDATE SET maybeboard_category_id = excluded.maybeboard_category_id`,
      [newId(), deckId, oracleId, categoryId],
    );
  }
}

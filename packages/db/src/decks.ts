import { type PrintedCard, isSpotlightCard } from '@cluestone/domain';

import { getCards } from './cards';
import type { SqlDatabase, SqlValue } from './migrate';
import { deckSeats } from './shared';
import type { DeckEntryRow, DeckRevisionRow, DeckRow } from './rows';

/**
 * Your decks and their revisions, following database/decks.md.
 *
 * A deck's card list lives in its newest revision. A revision that a game has
 * used keeps its cards: the first edit after a game that changes them (a card,
 * a count or the commander) copies the list into a new revision and changes the
 * copy. Edits before the next game fold into the current revision, so a revision
 * is "the list between two games". A new printing or finish, tokens and the
 * maybeboard don't change how the deck plays, so they are edited in place.
 */

export type DeckStatus = DeckRow['status'];
export const deckStatuses = [
  { id: 'ready', label: 'Ready' },
  { id: 'wip', label: 'Work in progress' },
  { id: 'archived', label: 'Archived' },
] as const satisfies readonly { id: DeckStatus; label: string }[];

export const deckNameLimit = 64;

export interface Ids {
  newId: () => string;
  now?: () => Date;
}

function timestamp(ids: Ids): string {
  return (ids.now?.() ?? new Date()).toISOString();
}

/** Trims a deck name and checks it fits the 1 to 64 character limit. */
export function cleanDeckName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, ' ');
  if (trimmed.length === 0) throw new RangeError('A deck needs a name.');
  if (trimmed.length > deckNameLimit) throw new RangeError(`A deck name can be at most ${deckNameLimit} characters.`);
  return trimmed;
}

/** A deck in the library, with the size of its main list. */
export interface DeckSummary extends DeckRow {
  revision_number: number;
  card_count: number;
  /** The printing whose art shows on the deck's tile: its chosen artwork, or its first commander. */
  cover_printing_id: string | null;
  /** The current revision's commanders, by name, joined with " & "; null when none is set or cached. */
  commander_names: string | null;
  /** Finished games this deck's owner played with it (any revision): won, lost, and all including draws. */
  wins: number;
  losses: number;
  draws: number;
  games: number;
}

export async function createDeck(
  db: SqlDatabase,
  profileId: string,
  name: string,
  ids: Ids,
  options: { status?: DeckStatus } = {},
): Promise<DeckRow> {
  const at = timestamp(ids);
  const deck: DeckRow = {
    id: ids.newId(),
    profile_id: profileId,
    name: cleanDeckName(name),
    status: options.status ?? 'wip',
    theorycrafted: 0,
    bracket_level: null,
    artwork: null,
    tags: '[]',
    color_identity: null,
    overview: null,
    primer: null,
    created_at: at,
    updated_at: at,
  };
  await db.transaction(async (tx) => {
    await tx.runAsync(
      `INSERT INTO deck (id, profile_id, name, status, theorycrafted, bracket_level, artwork, tags, color_identity, overview, primer,
         created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        deck.id,
        deck.profile_id,
        deck.name,
        deck.status,
        deck.theorycrafted,
        deck.bracket_level,
        deck.artwork,
        deck.tags,
        deck.color_identity,
        deck.overview,
        deck.primer,
        deck.created_at,
        deck.updated_at,
      ],
    );
    await tx.runAsync('INSERT INTO deck_revision (id, deck_id, number, created_at) VALUES (?, ?, 1, ?)', [ids.newId(), deck.id, at]);
  });
  return deck;
}

/** Every deck of a profile, newest change first. */
export async function listDecks(db: SqlDatabase, profileId: string): Promise<DeckSummary[]> {
  return db.getAllAsync<DeckSummary>(
    `SELECT deck.*,
       (SELECT MAX(number) FROM deck_revision WHERE deck_id = deck.id) AS revision_number,
       COALESCE((SELECT SUM(entry.quantity) FROM deck_entry entry
         WHERE entry.section = 'main'
           AND entry.revision_id = (SELECT id FROM deck_revision WHERE deck_id = deck.id ORDER BY number DESC LIMIT 1)), 0) AS card_count,
       COALESCE(deck.artwork, (SELECT entry.printing_id FROM deck_entry entry
         WHERE entry.section = 'main' AND entry.commander = 1
           AND entry.revision_id = (SELECT id FROM deck_revision WHERE deck_id = deck.id ORDER BY number DESC LIMIT 1)
         ORDER BY entry.id LIMIT 1)) AS cover_printing_id,
       (SELECT group_concat(name, ' & ') FROM (SELECT oracle.name FROM deck_entry entry
         JOIN card_printing printing ON printing.id = entry.printing_id
         JOIN oracle_card oracle ON oracle.id = printing.oracle_id
         WHERE entry.section = 'main' AND entry.commander = 1
           AND entry.revision_id = (SELECT id FROM deck_revision WHERE deck_id = deck.id ORDER BY number DESC LIMIT 1)
         ORDER BY entry.id)) AS commander_names,
       COALESCE(record.wins, 0) AS wins,
       COALESCE(record.losses, 0) AS losses,
       COALESCE(record.draws, 0) AS draws,
       COALESCE(record.games, 0) AS games
     FROM deck
     LEFT JOIN (
       SELECT played.deck_id,
         SUM(played.status = 'completed' AND played.winner_seat = played.seat) AS wins,
         -- A completed game without a winner seat is one whose winner wasn't recorded: a loss.
         SUM(played.status = 'completed' AND (played.winner_seat IS NULL OR played.winner_seat <> played.seat)) AS losses,
         SUM(played.status = 'drawn') AS draws,
         COUNT(*) AS games
       FROM (${deckSeats}) played
       GROUP BY played.deck_id
     ) record ON record.deck_id = deck.id
     WHERE deck.profile_id = ? ORDER BY deck.updated_at DESC`,
    [profileId],
  );
}

export async function getDeck(db: SqlDatabase, deckId: string): Promise<DeckRow | null> {
  return db.getFirstAsync<DeckRow>('SELECT * FROM deck WHERE id = ?', [deckId]);
}

/** The fields of a deck that can be changed directly (not its card list). */
export interface DeckChanges {
  name?: string;
  status?: DeckStatus;
  theorycrafted?: boolean;
  bracketLevel?: number | null;
  artwork?: string | null;
  tags?: string[];
  colorIdentity?: string[] | null;
  overview?: string | null;
  primer?: string | null;
}

export async function updateDeck(db: SqlDatabase, deckId: string, changes: DeckChanges, ids: Pick<Ids, 'now'> = {}): Promise<void> {
  const columns: string[] = [];
  const values: SqlValue[] = [];
  const set = (column: string, value: SqlValue) => {
    columns.push(`${column} = ?`);
    values.push(value);
  };
  if (changes.name !== undefined) set('name', cleanDeckName(changes.name));
  if (changes.status !== undefined) set('status', changes.status);
  if (changes.theorycrafted !== undefined) set('theorycrafted', changes.theorycrafted ? 1 : 0);
  if (changes.bracketLevel !== undefined) {
    const level = changes.bracketLevel;
    if (level !== null && !(Number.isInteger(level) && level >= 1 && level <= 5)) throw new RangeError('Brackets go from 1 to 5.');
    set('bracket_level', level);
  }
  if (changes.artwork !== undefined) set('artwork', changes.artwork);
  if (changes.tags !== undefined) set('tags', JSON.stringify([...new Set(changes.tags.map((tag) => tag.trim()).filter(Boolean))]));
  if (changes.colorIdentity !== undefined) set('color_identity', changes.colorIdentity ? JSON.stringify(changes.colorIdentity) : null);
  if (changes.overview !== undefined) set('overview', changes.overview);
  if (changes.primer !== undefined) set('primer', changes.primer);
  if (columns.length === 0) return;
  set('updated_at', timestamp({ newId: () => '', now: ids.now }));
  await db.runAsync(`UPDATE deck SET ${columns.join(', ')} WHERE id = ?`, [...values, deckId]);
}

/** Deletes a deck with its revisions, entries and card notes. Games that used it keep their seats but lose the link. */
export async function deleteDeck(db: SqlDatabase, deckId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.runAsync(
      'UPDATE game_seat SET deck_revision_id = NULL WHERE deck_revision_id IN (SELECT id FROM deck_revision WHERE deck_id = ?)',
      [deckId],
    );
    await tx.runAsync('DELETE FROM deck_entry WHERE revision_id IN (SELECT id FROM deck_revision WHERE deck_id = ?)', [deckId]);
    await tx.runAsync('DELETE FROM deck_revision WHERE deck_id = ?', [deckId]);
    await tx.runAsync('DELETE FROM deck_card_annotation WHERE deck_id = ?', [deckId]);
    await tx.runAsync('DELETE FROM deck_maybeboard_category WHERE deck_id = ?', [deckId]);
    await tx.runAsync('DELETE FROM deck WHERE id = ?', [deckId]);
  });
}

// ---------------------------------------------------------------------------
// Revisions and the card list

export async function currentRevision(db: SqlDatabase, deckId: string): Promise<DeckRevisionRow | null> {
  return db.getFirstAsync<DeckRevisionRow>('SELECT * FROM deck_revision WHERE deck_id = ? ORDER BY number DESC LIMIT 1', [deckId]);
}

/** Every revision of the profile's decks, oldest first, with its deck's name: the deck revisions on a timeline of all play. */
export async function listAllRevisions(db: SqlDatabase, profileId: string): Promise<(DeckRevisionRow & { deck_name: string })[]> {
  return db.getAllAsync<DeckRevisionRow & { deck_name: string }>(
    `SELECT revision.*, deck.name AS deck_name FROM deck_revision revision
     JOIN deck ON deck.id = revision.deck_id WHERE deck.profile_id = ? ORDER BY revision.created_at`,
    [profileId],
  );
}

export async function listRevisions(db: SqlDatabase, deckId: string): Promise<DeckRevisionRow[]> {
  return db.getAllAsync<DeckRevisionRow>('SELECT * FROM deck_revision WHERE deck_id = ? ORDER BY number', [deckId]);
}

/** Saves the player's note on one revision; an empty one clears it. A played revision's cards are read-only, its note isn't. */
export async function setRevisionNote(db: SqlDatabase, revisionId: string, note: string): Promise<void> {
  await db.runAsync('UPDATE deck_revision SET note = ? WHERE id = ?', [note.trim() || null, revisionId]);
}

/** Whether a game has been played with this revision, which makes it read-only. */
export async function isRevisionPlayed(db: SqlDatabase, revisionId: string): Promise<boolean> {
  const row = await db.getFirstAsync<{ played: number }>(
    'SELECT EXISTS (SELECT 1 FROM game_seat WHERE deck_revision_id = ?) AS played',
    [revisionId],
  );
  return row?.played === 1;
}

export async function listEntries(db: SqlDatabase, revisionId: string): Promise<DeckEntryRow[]> {
  return db.getAllAsync<DeckEntryRow>('SELECT * FROM deck_entry WHERE revision_id = ? ORDER BY section, commander DESC, id', [revisionId]);
}

/** A change to one card row of a deck's list. */
export type EntryEdit =
  | { kind: 'add'; printingId: string; quantity?: number; finish?: DeckEntryRow['finish']; section?: DeckEntryRow['section']; commander?: boolean }
  | {
      kind: 'update';
      entryId: string;
      changes: Partial<Pick<DeckEntryRow, 'printing_id' | 'quantity' | 'finish' | 'section'>> & { commander?: boolean };
    }
  | { kind: 'remove'; entryId: string };

type ListRow = Pick<DeckEntryRow, 'printing_id' | 'quantity' | 'section' | 'commander'>;

/**
 * Whether two lists are the same deck to play: the same cards in the main deck, as many of each,
 * and the same commanders. A card is its Oracle card, so another printing or finish of it is the
 * same card; tokens and the maybeboard aren't part of the deck. (A printing this device hasn't
 * cached counts as its own card.)
 */
async function sameDeck(db: SqlDatabase, first: readonly ListRow[], second: readonly ListRow[]): Promise<boolean> {
  const cards = await getCards(db, [...first, ...second].map((row) => row.printing_id));
  const count = (rows: readonly ListRow[]) => {
    const counts = new Map<string, number>();
    for (const row of rows) {
      if (row.section !== 'main') continue;
      const key = `${cards.get(row.printing_id)?.oracleId ?? row.printing_id} ${row.commander}`;
      counts.set(key, (counts.get(key) ?? 0) + row.quantity);
    }
    return counts;
  };
  const had = count(first);
  const has = count(second);
  return had.size === has.size && [...has].every(([key, quantity]) => had.get(key) === quantity);
}

/** Whether these edits change the deck that gets played (see sameDeck). */
async function changesDeck(db: SqlDatabase, edits: readonly EntryEdit[], entries: readonly DeckEntryRow[]): Promise<boolean> {
  const after = new Map<string, ListRow>(entries.map((entry) => [entry.id, entry]));
  edits.forEach((edit, index) => {
    if (edit.kind === 'remove') after.delete(edit.entryId);
    else if (edit.kind === 'add')
      after.set(`added ${index}`, { printing_id: edit.printingId, quantity: edit.quantity ?? 1, section: edit.section ?? 'main', commander: edit.commander ? 1 : 0 });
    else {
      const row = after.get(edit.entryId);
      if (!row) return;
      const { printing_id, quantity, section, commander } = edit.changes;
      after.set(edit.entryId, {
        printing_id: printing_id ?? row.printing_id,
        quantity: quantity ?? row.quantity,
        section: section ?? row.section,
        commander: commander === undefined ? row.commander : commander ? 1 : 0,
      });
    }
  });
  return !(await sameDeck(db, entries, [...after.values()]));
}

/**
 * Takes the current revision away and gives its rows to the one before it, for when both are the
 * same deck: new printings, tokens and the maybeboard are kept, as are the rows' ids.
 */
async function giveToRevisionBefore(tx: SqlDatabase, latestId: string, beforeId: string): Promise<void> {
  // In this order, so that each change can also be sent to the account on its own.
  await tx.runAsync('DELETE FROM deck_entry WHERE revision_id = ?', [beforeId]);
  await tx.runAsync('UPDATE deck_entry SET revision_id = ? WHERE revision_id = ?', [beforeId, latestId]);
  await tx.runAsync('DELETE FROM deck_revision WHERE id = ?', [latestId]);
}

/**
 * Drops the current revision when it's the same deck as the one before it, as when a change was
 * undone again. A revision that was played or has a note stays. Returns the revision before, or
 * null when there was nothing to drop.
 */
async function foldUnchangedRevision(tx: SqlDatabase, deckId: string): Promise<DeckRevisionRow | null> {
  const [latest, before] = await tx.getAllAsync<DeckRevisionRow>('SELECT * FROM deck_revision WHERE deck_id = ? ORDER BY number DESC LIMIT 2', [deckId]);
  if (!latest || !before || latest.note?.trim() || (await isRevisionPlayed(tx, latest.id))) return null;
  const now = await listEntries(tx, latest.id);
  // Two empty lists say nothing, such as while a deck is still downloading.
  if (!now.some((entry) => entry.section === 'main') || !(await sameDeck(tx, await listEntries(tx, before.id), now))) return null;
  await giveToRevisionBefore(tx, latest.id, before.id);
  return before;
}

/** The maybeboard rows of a list that are still ideas next to these cards: not the ones that are in the deck. */
async function maybeboardBeside(db: SqlDatabase, deck: readonly DeckEntryRow[], list: readonly DeckEntryRow[]): Promise<DeckEntryRow[]> {
  const cards = await getCards(db, [...deck, ...list].map((entry) => entry.printing_id));
  const cardOf = (entry: DeckEntryRow) => cards.get(entry.printing_id)?.oracleId ?? entry.printing_id;
  const inDeck = new Set(deck.filter((entry) => entry.section === 'main').map(cardOf));
  return list.filter((entry) => entry.section === 'maybeboard' && !inDeck.has(cardOf(entry)));
}

/** The ids of a deck's revisions that a game was played with (live games too), which can't be deleted. */
export async function listPlayedRevisions(db: SqlDatabase, deckId: string): Promise<Set<string>> {
  const rows = await db.getAllAsync<{ id: string }>(
    'SELECT DISTINCT revision.id FROM deck_revision revision JOIN game_seat seat ON seat.deck_revision_id = revision.id WHERE revision.deck_id = ?',
    [deckId],
  );
  return new Set(rows.map((row) => row.id));
}

/**
 * Deletes one revision with its card list and note. Deleting the current one puts the deck back on
 * the revision before it, with the maybeboard as it is now. A revision that a game was played with
 * can't be deleted, because the game would no longer know its deck, and neither can a deck's only one.
 * The others keep their numbers.
 */
export async function deleteRevision(db: SqlDatabase, deckId: string, revisionId: string, ids: Pick<Ids, 'now'> = {}): Promise<void> {
  await db.transaction(async (tx) => {
    const revisions = await listRevisions(tx, deckId);
    const index = revisions.findIndex((revision) => revision.id === revisionId);
    if (index < 0) throw new Error('This deck doesn’t have that revision.');
    if (revisions.length === 1) throw new Error('A deck needs a revision.');
    if (await isRevisionPlayed(tx, revisionId)) throw new Error('Games were played with this revision.');
    const before = index === revisions.length - 1 ? revisions[index - 1] : undefined;
    if (before) {
      const now = await listEntries(tx, revisionId);
      const old = await listEntries(tx, before.id);
      if (await sameDeck(tx, old, now)) await giveToRevisionBefore(tx, revisionId, before.id);
      else {
        await tx.runAsync("DELETE FROM deck_entry WHERE revision_id = ? AND section = 'maybeboard'", [before.id]);
        for (const entry of await maybeboardBeside(tx, old, now)) await tx.runAsync('UPDATE deck_entry SET revision_id = ? WHERE id = ?', [before.id, entry.id]);
      }
    }
    await tx.runAsync('DELETE FROM deck_entry WHERE revision_id = ?', [revisionId]);
    await tx.runAsync('DELETE FROM deck_revision WHERE id = ?', [revisionId]);
    await tx.runAsync('UPDATE deck SET updated_at = ? WHERE id = ?', [timestamp({ newId: () => '', now: ids.now }), deckId]);
  });
}

/** Whether an edit would leave the list as it is, like saving a card without changing anything. */
function changesNothing(edit: EntryEdit, entries: ReadonlyMap<string, DeckEntryRow>): boolean {
  if (edit.kind !== 'update') return false;
  const entry = entries.get(edit.entryId);
  if (!entry) return false;
  const { commander, ...rest } = edit.changes;
  if (commander !== undefined && (commander ? 1 : 0) !== entry.commander) return false;
  return Object.entries(rest).every(([column, value]) => value === undefined || entry[column as keyof DeckEntryRow] === value);
}

/**
 * Changes a deck's card list.
 *
 * Every revision shows on the deck's timeline, so only three things may make one: a new deck, a
 * change to the deck itself after a game was played with it (here), and a revert the player asked
 * for (revertToRevision). Printings, finishes, tokens, the maybeboard and deck settings never do.
 *
 * If the current revision has been played and the
 * edits change the deck itself (see changesDeck), the list is first copied into
 * a new revision, and the edits apply to the copy; entry ids from the old
 * revision are matched to their copies. Other edits apply in place, and edits
 * that change nothing are skipped. When the edits undo everything that was new in a revision, it
 * is dropped again. Returns the revision that holds the list now.
 */
export async function editDeckList(db: SqlDatabase, deckId: string, edits: readonly EntryEdit[], ids: Ids): Promise<DeckRevisionRow> {
  const at = timestamp(ids);
  return db.transaction(async (tx) => {
    let revision = await currentRevision(tx, deckId);
    if (!revision) throw new Error('This deck has no revision.');
    const current = await listEntries(tx, revision.id);
    const byId = new Map(current.map((entry) => [entry.id, entry]));
    edits = edits.filter((edit) => !changesNothing(edit, byId));
    if (!edits.length) return revision;
    const copies = new Map<string, string>();
    if ((await isRevisionPlayed(tx, revision.id)) && (await changesDeck(tx, edits, current))) {
      const next: DeckRevisionRow = { id: ids.newId(), deck_id: deckId, number: revision.number + 1, note: null, created_at: at };
      await tx.runAsync('INSERT INTO deck_revision (id, deck_id, number, created_at) VALUES (?, ?, ?, ?)', [
        next.id,
        next.deck_id,
        next.number,
        next.created_at,
      ]);
      for (const entry of await listEntries(tx, revision.id)) {
        const id = ids.newId();
        copies.set(entry.id, id);
        await tx.runAsync(
          'INSERT INTO deck_entry (id, revision_id, printing_id, quantity, finish, section, commander) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [id, next.id, entry.printing_id, entry.quantity, entry.finish, entry.section, entry.commander],
        );
      }
      revision = next;
    }
    const entryId = (id: string) => copies.get(id) ?? id;
    for (const edit of edits) {
      switch (edit.kind) {
        case 'add': {
          const quantity = edit.quantity ?? 1;
          if (!Number.isSafeInteger(quantity) || quantity < 1) throw new RangeError('A card needs a quantity of at least 1.');
          await tx.runAsync(
            'INSERT INTO deck_entry (id, revision_id, printing_id, quantity, finish, section, commander) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [ids.newId(), revision.id, edit.printingId, quantity, edit.finish ?? 'nonfoil', edit.section ?? 'main', edit.commander ? 1 : 0],
          );
          break;
        }
        case 'update': {
          const { commander, ...rest } = edit.changes;
          const columns: string[] = [];
          const values: SqlValue[] = [];
          for (const [column, value] of Object.entries(rest)) {
            if (value === undefined) continue;
            if (column === 'quantity' && (!Number.isSafeInteger(value) || (value as number) < 1)) {
              throw new RangeError('A card needs a quantity of at least 1.');
            }
            columns.push(`${column} = ?`);
            values.push(value as SqlValue);
          }
          if (commander !== undefined) {
            columns.push('commander = ?');
            values.push(commander ? 1 : 0);
          }
          if (columns.length) {
            await tx.runAsync(`UPDATE deck_entry SET ${columns.join(', ')} WHERE id = ? AND revision_id = ?`, [
              ...values,
              entryId(edit.entryId),
              revision.id,
            ]);
          }
          break;
        }
        case 'remove':
          await tx.runAsync('DELETE FROM deck_entry WHERE id = ? AND revision_id = ?', [entryId(edit.entryId), revision.id]);
          break;
      }
    }
    await tx.runAsync('UPDATE deck SET updated_at = ? WHERE id = ?', [at, deckId]);
    return (await foldUnchangedRevision(tx, deckId)) ?? revision;
  });
}

/**
 * Makes a deck's list the same as one of its revisions again. The list goes into a new revision,
 * also when the current one hasn't been played, so nothing is lost and a revert can be reverted.
 * The maybeboard stays as it is now, except for cards that go back into the deck. Returns the new
 * revision, or null when the deck already has these cards.
 */
export async function revertToRevision(db: SqlDatabase, deckId: string, revisionId: string, ids: Ids): Promise<DeckRevisionRow | null> {
  const at = timestamp(ids);
  return db.transaction(async (tx) => {
    const latest = await currentRevision(tx, deckId);
    const target = await tx.getFirstAsync<DeckRevisionRow>('SELECT * FROM deck_revision WHERE id = ? AND deck_id = ?', [revisionId, deckId]);
    if (!latest || !target) throw new Error('This deck doesn’t have that revision.');
    const now = await listEntries(tx, latest.id);
    const restored = (await listEntries(tx, target.id)).filter((entry) => entry.section !== 'maybeboard');
    const edits: EntryEdit[] = [
      ...now.filter((entry) => entry.section !== 'maybeboard').map((entry) => ({ kind: 'remove' as const, entryId: entry.id })),
      ...restored.map((entry) => ({
        kind: 'add' as const,
        printingId: entry.printing_id,
        quantity: entry.quantity,
        section: entry.section,
        commander: entry.commander === 1,
      })),
    ];
    if (!(await changesDeck(tx, edits, now))) return null;
    const maybeboard = await maybeboardBeside(tx, restored, now);
    const next: DeckRevisionRow = { id: ids.newId(), deck_id: deckId, number: latest.number + 1, note: null, created_at: at };
    await tx.runAsync('INSERT INTO deck_revision (id, deck_id, number, created_at) VALUES (?, ?, ?, ?)', [next.id, next.deck_id, next.number, next.created_at]);
    for (const entry of [...restored, ...maybeboard])
      await tx.runAsync('INSERT INTO deck_entry (id, revision_id, printing_id, quantity, finish, section, commander) VALUES (?, ?, ?, ?, ?, ?, ?)', [
        ids.newId(),
        next.id,
        entry.printing_id,
        entry.quantity,
        entry.finish,
        entry.section,
        entry.commander,
      ]);
    await tx.runAsync('UPDATE deck SET updated_at = ? WHERE id = ?', [at, deckId]);
    return next;
  });
}

/** A card in one of your decks' current lists, for the home page's Card spotlight. */
export interface SpotlightEntry {
  entry_id: string;
  printing_id: string;
  deck_id: string;
  deck_name: string;
  name: string;
}

/**
 * The main-deck cards (commanders included) in the current list of each of a
 * player's decks, one entry per card name, except basic lands and staples
 * (isSpotlightCard). Archived decks are left out.
 */
export async function listSpotlightCards(db: SqlDatabase, profileId: string): Promise<SpotlightEntry[]> {
  const rows = await db.getAllAsync<SpotlightEntry & { type_line: string | null }>(
    `SELECT entry.id AS entry_id, entry.printing_id, deck.id AS deck_id, deck.name AS deck_name,
       oracle_card.name, oracle_card.type_line
     FROM deck
     JOIN deck_revision revision ON revision.deck_id = deck.id
       AND revision.number = (SELECT MAX(number) FROM deck_revision latest WHERE latest.deck_id = deck.id)
     JOIN deck_entry entry ON entry.revision_id = revision.id AND entry.section = 'main'
     JOIN card_printing ON card_printing.id = entry.printing_id
     JOIN oracle_card ON oracle_card.id = card_printing.oracle_id
     WHERE deck.profile_id = ? AND deck.status <> 'archived'
     ORDER BY deck.name COLLATE NOCASE, entry.id`,
    [profileId],
  );
  const seen = new Set<string>();
  const cards: SpotlightEntry[] = [];
  for (const { type_line: typeLine, ...row } of rows) {
    const key = row.name.toLowerCase();
    if (seen.has(key) || !isSpotlightCard({ name: row.name, typeLine })) continue;
    seen.add(key);
    cards.push(row);
  }
  return cards;
}

/**
 * Works out the color identity of decks that never got one, from the commanders of their current list. A deck
 * made without its commander's card data (from a friend's shortcut) has none, and would show as colorless.
 * Decks whose commander isn't cached yet wait for the next call. Returns how many were filled in.
 */
export async function fillColorIdentities(db: SqlDatabase): Promise<number> {
  const rows = await db.getAllAsync<{ deck_id: string; identity: string | null }>(
    `SELECT deck.id AS deck_id, oracle_card.color_identity AS identity
     FROM deck
     JOIN deck_entry entry ON entry.commander = 1 AND entry.section = 'main'
       AND entry.revision_id = (SELECT id FROM deck_revision WHERE deck_id = deck.id ORDER BY number DESC LIMIT 1)
     LEFT JOIN card_printing ON card_printing.id = entry.printing_id
     LEFT JOIN oracle_card ON oracle_card.id = card_printing.oracle_id
     WHERE deck.color_identity IS NULL`,
    [],
  );
  const byDeck = new Map<string, (string | null)[]>();
  for (const row of rows) byDeck.set(row.deck_id, [...(byDeck.get(row.deck_id) ?? []), row.identity]);
  let filled = 0;
  for (const [deckId, identities] of byDeck) {
    if (identities.includes(null)) continue;
    const colors = new Set(identities.flatMap((identity) => JSON.parse(identity!) as string[]));
    const identity = JSON.stringify(['W', 'U', 'B', 'R', 'G'].filter((color) => colors.has(color)));
    await db.runAsync('UPDATE deck SET color_identity = ? WHERE id = ? AND color_identity IS NULL', [identity, deckId]);
    filled += 1;
  }
  return filled;
}


/** One deck that has a card, with the printing that deck uses. */
export interface CardInDeck {
  deckId: string;
  deckName: string;
  status: string;
  /** The deck's row for the card, so the deck page can open it. */
  entryId: string;
  finish: DeckEntryRow['finish'];
  commander: boolean;
  /** The card's status ids in this deck (Owned, Proxy …). */
  statuses: string[];
  printing?: PrintedCard;
}

/** A card and every deck it's in. */
export interface CardFound {
  oracleId: string;
  name: string;
  decks: CardInDeck[];
}

const maxFoundCards = 30;

interface FoundRow {
  deck_id: string;
  deck_name: string;
  status: string;
  oracle_id: string;
  card_name: string;
  entry_id: string;
  printing_id: string;
  finish: DeckEntryRow['finish'];
  commander: number;
  statuses: string | null;
}

/**
 * Cards whose name contains the text, with each of your decks that has one in its current list.
 * A deck with several copies shows once. Only the main list counts, not the maybeboard or tokens.
 * Searches the cards cached on this device, which every card in a deck you've opened is.
 */
export async function findCardInDecks(db: SqlDatabase, profileId: string, text: string): Promise<CardFound[]> {
  const query = text.trim();
  if (!query) return [];
  const pattern = `%${query.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
  return searchDeckCards(db, profileId, "oracle.name LIKE ? ESCAPE '\\'", [pattern]);
}

/** The decks other than `exceptDeckId` that have this Oracle card, with the printing each uses. */
export async function findOtherDecksWithCard(db: SqlDatabase, profileId: string, oracleId: string, exceptDeckId: string): Promise<CardInDeck[]> {
  const found = await searchDeckCards(db, profileId, 'oracle.id = ? AND deck.id <> ?', [oracleId, exceptDeckId]);
  return found[0]?.decks ?? [];
}

async function searchDeckCards(db: SqlDatabase, profileId: string, condition: string, params: string[]): Promise<CardFound[]> {
  const rows = await db.getAllAsync<FoundRow>(
    `SELECT deck.id AS deck_id, deck.name AS deck_name, deck.status, oracle.id AS oracle_id, oracle.name AS card_name,
       entry.id AS entry_id, entry.printing_id, entry.finish, entry.commander, note.statuses
     FROM deck
     JOIN deck_revision revision ON revision.deck_id = deck.id
       AND revision.number = (SELECT MAX(number) FROM deck_revision WHERE deck_id = deck.id)
     JOIN deck_entry entry ON entry.revision_id = revision.id AND entry.section = 'main'
     JOIN card_printing printing ON printing.id = entry.printing_id
     JOIN oracle_card oracle ON oracle.id = printing.oracle_id
     LEFT JOIN deck_card_annotation note ON note.deck_id = deck.id AND note.oracle_id = oracle.id
     WHERE deck.profile_id = ? AND ${condition}
     ORDER BY oracle.name COLLATE NOCASE, deck.name COLLATE NOCASE, entry.id`,
    [profileId, ...params],
  );
  const printings = await getCards(
    db,
    rows.map((row) => row.printing_id),
  );
  const found = new Map<string, CardFound>();
  const seen = new Set<string>();
  for (const row of rows) {
    // A deck with more than one row for the same card shows once.
    const key = `${row.oracle_id}:${row.deck_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    let card = found.get(row.oracle_id);
    if (!card) {
      if (found.size >= maxFoundCards) continue;
      card = { oracleId: row.oracle_id, name: row.card_name, decks: [] };
      found.set(row.oracle_id, card);
    }
    card.decks.push({
      deckId: row.deck_id,
      deckName: row.deck_name,
      status: row.status,
      entryId: row.entry_id,
      finish: row.finish,
      commander: row.commander === 1,
      statuses: readStatuses(row.statuses),
      printing: printings.get(row.printing_id),
    });
  }
  return [...found.values()];
}

function readStatuses(json: string | null): string[] {
  try {
    const list: unknown = JSON.parse(json ?? '[]');
    return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

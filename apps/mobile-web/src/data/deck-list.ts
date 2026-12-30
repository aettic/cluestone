import {
  type CardAnnotation,
  type DeckEntryRow,
  listAnnotations,
  listMaybeboardAssignments,
  listMaybeboardCategories,
  moveToMaybeboardCategory,
  saveAnnotation,
  type EntryEdit,
  currentRevision,
  deleteRevision,
  editDeckList,
  getCards,
  getDeck,
  listEntries,
  listRevisions,
  revertToRevision,
  saveCards,
  updateDeck,
  writeSetting,
 SqlDatabase } from '@cluestone/db';
import { type DeckSection, type DiffCard, type Finish, type PrintedCard, diffRevisions, pricesAreStale, roleId, statusIdFor } from '@cluestone/domain';
import { randomUUID } from 'expo-crypto';

import { scryfall } from '@/data/scryfall';

export interface ListEntry extends DeckEntryRow {
  /** The cached card, unless it hasn't been fetched from Scryfall yet. */
  card?: PrintedCard;
  /** The player's statuses and role edits for this card in this deck. */
  annotation?: CardAnnotation;
  /** The maybeboard category the card is in, by id; none for Uncategorized. */
  maybeboardCategory?: string;
}

const ids = { newId: randomUUID };

/** A deck with its current revision's cards. Cards missing from the cache are fetched from Scryfall when online. */
export async function loadDeckList(db: SqlDatabase, deckId: string, revisionNumber?: number) {
  const deck = await getDeck(db, deckId);
  if (!deck) return null;
  // A past revision's snapshot when a number is given; otherwise the current one.
  const revision =
    revisionNumber === undefined ? await currentRevision(db, deckId) : ((await listRevisions(db, deckId)).find((row) => row.number === revisionNumber) ?? null);
  const rows = revision ? await listEntries(db, revision.id) : [];
  let cards = await getCards(
    db,
    rows.map((row) => row.printing_id),
  );
  // Cards cached before rarity was kept are fetched again, so Sort by rarity has it. So are cards whose
  // prices are over a day old, since Scryfall updates prices daily.
  const missing = rows.filter((row) => !cards.get(row.printing_id)?.rarity || pricesAreStale(cards.get(row.printing_id)?.pricesAt)).map((row) => ({ id: row.printing_id }));
  if (missing.length) {
    try {
      const found = await scryfall.collection(missing);
      await saveCards(db, found.cards);
      cards = await getCards(
        db,
        rows.map((row) => row.printing_id),
      );
    } catch {
      // Offline: the rows show without card details until the next try.
    }
  }
  const annotations = await listAnnotations(db, deckId);
  const assignments = await listMaybeboardAssignments(db, deckId);
  const entries: ListEntry[] = rows.map((row) => {
    const card = cards.get(row.printing_id);
    return {
      ...row,
      card,
      annotation: card ? annotations.get(card.oracleId) : undefined,
      maybeboardCategory: card ? assignments.get(card.oracleId) : undefined,
    };
  });
  const categories = await listMaybeboardCategories(db, deckId);
  return { deck, revision, entries, categories };
}

/** A card's place in the deck's current list, by Oracle card: in the deck itself if it's there, else the maybeboard or tokens. */
export async function currentEntryOf(db: SqlDatabase, deckId: string, oracleId: string): Promise<string | undefined> {
  const revision = await currentRevision(db, deckId);
  if (!revision) return undefined;
  const rows = await listEntries(db, revision.id);
  const cards = await getCards(
    db,
    rows.map((row) => row.printing_id),
  );
  const found = rows.filter((row) => cards.get(row.printing_id)?.oracleId === oracleId);
  return (found.find((row) => row.section === 'main') ?? found[0])?.id;
}

/** Keeps the deck's color identity in step with its commanders. A deck with no commander keeps its last identity. */
async function refreshColorIdentity(db: SqlDatabase, deckId: string) {
  const revision = await currentRevision(db, deckId);
  if (!revision) return;
  const commanders = (await listEntries(db, revision.id)).filter((row) => row.commander === 1 && row.section === 'main');
  if (commanders.length === 0) return;
  const cards = await getCards(
    db,
    commanders.map((row) => row.printing_id),
  );
  const colors = new Set(commanders.flatMap((row) => cards.get(row.printing_id)?.colorIdentity ?? []));
  await updateDeck(db, deckId, { colorIdentity: ['W', 'U', 'B', 'R', 'G'].filter((color) => colors.has(color)) });
}

/** Changes a card's statuses or roles in a deck. */
export function annotateCard(db: SqlDatabase, deckId: string, oracleId: string, changes: Partial<CardAnnotation>) {
  return saveAnnotation(db, deckId, oracleId, changes, randomUUID);
}

/** Puts maybeboard cards into a category, or back into Uncategorized with null. */
export function moveToCategory(db: SqlDatabase, deckId: string, entries: readonly ListEntry[], categoryId: string | null) {
  const oracleIds = entries.flatMap((entry) => (entry.card ? [entry.card.oracleId] : []));
  return moveToMaybeboardCategory(db, deckId, oracleIds, categoryId, randomUUID);
}

export async function changeDeckList(db: SqlDatabase, deckId: string, edits: EntryEdit[]) {
  await editDeckList(db, deckId, edits, ids);
  await refreshColorIdentity(db, deckId);
}

/** Brings a revision's cards back as a new revision. Returns whether the deck changed (it may have these cards already). */
export async function revertDeck(db: SqlDatabase, deckId: string, revisionId: string): Promise<boolean> {
  const revision = await revertToRevision(db, deckId, revisionId, ids);
  if (revision) await refreshColorIdentity(db, deckId);
  return !!revision;
}

/** Deletes a revision no game was played with; deleting the current one goes back to the one before it. */
export async function deleteDeckRevision(db: SqlDatabase, deckId: string, revisionId: string): Promise<void> {
  await deleteRevision(db, deckId, revisionId);
  await refreshColorIdentity(db, deckId);
}

/**
 * Adds a card from Scryfall: one more copy if the same printing is already in
 * that section, otherwise a new row. A commander always gets its own row.
 */
export async function addCard(
  db: SqlDatabase,
  deckId: string,
  card: PrintedCard,
  options: { section?: DeckSection; commander?: boolean } = {},
) {
  await saveCards(db, [card]);
  const section = options.section ?? 'main';
  const revision = await currentRevision(db, deckId);
  const rows = revision ? await listEntries(db, revision.id) : [];
  const existing = options.commander
    ? undefined
    : rows.find((row) => row.printing_id === card.id && row.section === section && row.commander === 0);
  const finish = card.finishes.includes('nonfoil') ? 'nonfoil' : (card.finishes[0] ?? 'nonfoil');
  await changeDeckList(db, deckId, [
    existing
      ? { kind: 'update', entryId: existing.id, changes: { quantity: existing.quantity + 1 } }
      : { kind: 'add', printingId: card.id, finish, section, commander: options.commander },
  ]);
}

/** The setting that names a deck's companion by Oracle ID. The card itself is kept in the deck's tokens section, outside the 100 cards. */
export const companionSettingKey = (deckId: string) => `deck-companion:${deckId}`;

/** Makes a card the deck's companion, replacing the one it had (found by Oracle ID, since adding can copy the list into a new version). */
export async function setCompanion(db: SqlDatabase, deckId: string, card: PrintedCard, previousOracleId?: string): Promise<void> {
  await addCard(db, deckId, card, { section: 'tokens' });
  if (previousOracleId && previousOracleId !== card.oracleId) {
    const revision = await currentRevision(db, deckId);
    const rows = revision ? await listEntries(db, revision.id) : [];
    const cards = await getCards(db, rows.filter((row) => row.section === 'tokens').map((row) => row.printing_id));
    const old = rows.find((row) => row.section === 'tokens' && cards.get(row.printing_id)?.oracleId === previousOracleId);
    if (old) await changeDeckList(db, deckId, [{ kind: 'remove', entryId: old.id }]);
  }
  await writeSetting(db, companionSettingKey(deckId), card.oracleId);
}

/**
 * Adds each token to the deck's tokens, one copy, unless the deck has that token already
 * (the same Oracle card, in any printing). Returns how many were added.
 */
export async function addTokens(db: SqlDatabase, deckId: string, tokens: readonly PrintedCard[]): Promise<number> {
  const revision = await currentRevision(db, deckId);
  const rows = revision ? await listEntries(db, revision.id) : [];
  const have = new Set([...(await getCards(db, rows.filter((row) => row.section === 'tokens').map((row) => row.printing_id))).values()].map((card) => card.oracleId));
  const fresh = tokens.filter((token) => !have.has(token.oracleId));
  if (fresh.length === 0) return 0;
  await saveCards(db, fresh);
  await changeDeckList(
    db,
    deckId,
    fresh.map((token) => ({
      kind: 'add' as const,
      printingId: token.id,
      finish: token.finishes.includes('nonfoil') ? ('nonfoil' as const) : (token.finishes[0] ?? ('nonfoil' as const)),
      section: 'tokens' as const,
      commander: false,
    })),
  );
  return fresh.length;
}

/**
 * Brings imported cards into the deck. Replacing clears the list first;
 * adding puts copies onto matching rows (same printing, finish and place).
 */
/**
 * Brings imported cards into the deck, added to what's there or replacing it.
 * Categories and labels from the list are added to each card's roles and
 * statuses; a category that isn't a role yet becomes a new custom role.
 */
export async function importCards(
  db: SqlDatabase,
  deckId: string,
  cards: readonly {
    card: PrintedCard;
    quantity: number;
    finish: Finish;
    section: DeckSection;
    commander: boolean;
    roles?: readonly string[];
    statuses?: readonly string[];
  }[],
  replace: boolean,
) {
  await saveCards(
    db,
    cards.map(({ card }) => card),
  );
  const revision = await currentRevision(db, deckId);
  const rows = revision ? await listEntries(db, revision.id) : [];
  const edits: EntryEdit[] = replace ? rows.map((row) => ({ kind: 'remove', entryId: row.id })) : [];
  for (const { card, quantity, finish, section, commander } of cards) {
    const existing = replace
      ? undefined
      : rows.find(
          (row) => row.printing_id === card.id && row.finish === finish && row.section === section && row.commander === (commander ? 1 : 0),
        );
    edits.push(
      existing
        ? { kind: 'update', entryId: existing.id, changes: { quantity: existing.quantity + quantity } }
        : { kind: 'add', printingId: card.id, quantity, finish, section, commander },
    );
  }
  await changeDeckList(db, deckId, edits);

  const labelled = new Map<string, { roles: string[]; statuses: string[] }>();
  for (const { card, roles = [], statuses = [] } of cards) {
    if (roles.length === 0 && statuses.length === 0) continue;
    const labels = labelled.get(card.oracleId) ?? { roles: [], statuses: [] };
    labels.roles.push(...roles);
    labels.statuses.push(...statuses.map(statusIdFor));
    labelled.set(card.oracleId, labels);
  }
  if (labelled.size === 0) return;
  const annotations = await listAnnotations(db, deckId);
  for (const [oracleId, { roles, statuses }] of labelled) {
    const current = annotations.get(oracleId) ?? { statuses: [], addedRoles: [], removedRoles: [] };
    const ids = new Set(roles.map(roleId));
    await annotateCard(db, deckId, oracleId, {
      statuses: [...current.statuses, ...statuses],
      addedRoles: [...current.addedRoles, ...roles.filter((role) => !current.addedRoles.some((added) => roleId(added) === roleId(role)))],
      // A role the list gives the card overrides an earlier choice to take that default role off.
      removedRoles: current.removedRoles.filter((id) => !ids.has(id)),
    });
  }
}

/** What a revision changed from the one before it: how many cards (copies) came in and went out, and whether the commanders differ. */
export interface RevisionChanges {
  cardsIn: number;
  cardsOut: number;
  commander: boolean;
  /** The earlier revision (not the one right before) whose cards came back, as after a revert. */
  backTo?: number;
}

/**
 * How many cards each revision swapped in and out from the one before it, by Oracle
 * card where the card is cached. Cheap enough for a timeline: no Scryfall lookups.
 */
export async function revisionChanges(db: SqlDatabase, deckId: string): Promise<Map<string, RevisionChanges>> {
  const revisions = await listRevisions(db, deckId);
  const result = new Map<string, RevisionChanges>();
  let before: DiffCard[] | undefined;
  let ledBefore = '';
  // The newest revision with each list, and the list of the one before.
  const seen = new Map<string, number>();
  let listBefore = '';
  for (const revision of revisions) {
    const entries = (await listEntries(db, revision.id)).filter((entry) => entry.section === 'main');
    const cards = await getCards(db, entries.map((entry) => entry.printing_id));
    const list: DiffCard[] = entries.map((entry) => {
      const card = cards.get(entry.printing_id);
      return { key: card?.oracleId ?? entry.printing_id, name: card?.name ?? '', quantity: entry.quantity };
    });
    const led = [...new Set(list.filter((_, index) => entries[index]!.commander === 1).map((card) => card.key))].sort().join();
    const counts = new Map<string, number>();
    for (const card of list) counts.set(card.key, (counts.get(card.key) ?? 0) + card.quantity);
    const whole = list.length > 0 ? `${[...counts].map(([key, count]) => `${count} ${key}`).sort().join()} | ${led}` : '';
    if (before) {
      const diff = diffRevisions(before, list);
      const total = (counts: number[]) => counts.reduce((sum, count) => sum + count, 0);
      result.set(revision.id, {
        cardsIn: total([...diff.added.map((card) => card.quantity), ...diff.changed.map((card) => Math.max(0, card.to - card.from))]),
        cardsOut: total([...diff.removed.map((card) => card.quantity), ...diff.changed.map((card) => Math.max(0, card.from - card.to))]),
        commander: led !== ledBefore,
        backTo: whole && whole !== listBefore ? seen.get(whole) : undefined,
      });
    }
    before = list;
    ledBefore = led;
    listBefore = whole;
    if (whole) seen.set(whole, revision.number);
  }
  return result;
}

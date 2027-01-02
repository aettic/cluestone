import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  createDeck,
  currentRevision,
  deleteDeck,
  deleteRevision,
  editDeckList,
  findCardInDecks,
  findOtherDecksWithCard,
  ensureSelfProfile,
  getDeck,
  listDecks,
  listEntries,
  listPlayedRevisions,
  listRevisions,
  listSpotlightCards,
  migrate,
  revertToRevision,
  saveCards,
  setRevisionNote,
  updateDeck,
} from '../src';
import { openTestDatabase } from './node-database';

let db: ReturnType<typeof openTestDatabase>;
let counter = 0;
const ids = { newId: () => `id-${++counter}`, now: () => new Date(`2026-12-13T10:00:${String(counter % 60).padStart(2, '0')}Z`) };
let profileId: string;

beforeEach(async () => {
  db = openTestDatabase();
  counter = 0;
  await migrate(db);
  profileId = (await ensureSelfProfile(db, ids.newId)).id;
});
afterEach(() => db.close());

/** Seats a deck's current revision in a game, which makes that revision read-only. */
async function playWith(deckId: string) {
  const revision = await currentRevision(db, deckId);
  const game = ids.newId();
  await db.runAsync(
    "INSERT INTO game (id, played_on, status, created_at, updated_at) VALUES (?, '2026-12-13', 'completed', 'x', 'x')",
    [game],
  );
  await db.runAsync("UPDATE game SET winner_seat = 0 WHERE id = ?", [game]);
  await db.runAsync("INSERT INTO game_seat (id, game_id, seat, profile_id, deck_revision_id, color) VALUES (?, ?, 0, ?, ?, 'red')", [
    ids.newId(),
    game,
    profileId,
    revision!.id,
  ]);
}

describe('decks', () => {
  it('creates a deck with a first, empty revision', async () => {
    const deck = await createDeck(db, profileId, '  Moth-Eaten  ', ids);
    expect(deck.name).toBe('Moth-Eaten');
    expect(deck.status).toBe('wip');
    expect((await listRevisions(db, deck.id)).map((revision) => revision.number)).toEqual([1]);
    expect(await listDecks(db, profileId)).toMatchObject([{ id: deck.id, revision_number: 1, card_count: 0 }]);
  });

  it('keeps a note on a revision, played or not, and clears an empty one', async () => {
    const deck = await createDeck(db, profileId, 'Moth-Eaten', ids);
    await playWith(deck.id);
    const revision = await currentRevision(db, deck.id);
    await setRevisionNote(db, revision!.id, '  More removal.  ');
    expect((await listRevisions(db, deck.id)).map((entry) => entry.note)).toEqual(['More removal.']);
    await setRevisionNote(db, revision!.id, '   ');
    expect((await currentRevision(db, deck.id))?.note).toBeNull();
  });

  it('lists each deck with its commanders and its win/loss record', async () => {
    const deck = await createDeck(db, profileId, 'Bleeding Angels', ids);
    await saveCards(db, [
      {
        id: 'shilgengar',
        oracleId: 'o-shilgengar',
        name: 'Shilgengar, Sire of Famine',
        colors: ['B'],
        colorIdentity: ['B'],
        gameChanger: false,
        set: 'mh3',
        collectorNumber: '1',
        language: 'en',
        finishes: ['nonfoil'],
        promoTypes: [],
        images: [],
      },
    ]);
    await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'shilgengar', commander: true }], ids);
    expect(await listDecks(db, profileId)).toMatchObject([{ commander_names: 'Shilgengar, Sire of Famine', wins: 0, losses: 0, games: 0 }]);
    await playWith(deck.id);
    expect(await listDecks(db, profileId)).toMatchObject([{ wins: 1, losses: 0, games: 1 }]);
  });

  it('lists spotlight cards from current lists, without basics, staples or archived decks', async () => {
    const card = (id: string, name: string, typeLine: string) => ({
      id,
      oracleId: `o-${id}`,
      name,
      typeLine,
      colors: [],
      colorIdentity: [],
      gameChanger: false,
      set: 'mh3',
      collectorNumber: '1',
      language: 'en',
      finishes: ['nonfoil' as const],
      promoTypes: [],
      images: [],
    });
    await saveCards(db, [
      card('maniac', 'Laboratory Maniac', 'Creature — Human Wizard'),
      card('forest', 'Forest', 'Basic Land — Forest'),
      card('sol', 'Sol Ring', 'Artifact'),
      card('frog', 'Amphibian Downpour', 'Instant'),
    ]);
    const deck = await createDeck(db, profileId, 'Fool', ids);
    await editDeckList(
      db,
      deck.id,
      [
        { kind: 'add', printingId: 'maniac' },
        { kind: 'add', printingId: 'forest', quantity: 10 },
        { kind: 'add', printingId: 'sol' },
      ],
      ids,
    );
    const old = await createDeck(db, profileId, 'Old', ids);
    await editDeckList(db, old.id, [{ kind: 'add', printingId: 'frog' }], ids);
    await updateDeck(db, old.id, { status: 'archived' });
    expect(await listSpotlightCards(db, profileId)).toMatchObject([{ name: 'Laboratory Maniac', deck_id: deck.id, deck_name: 'Fool' }]);
  });

  it('refuses empty and overlong names', async () => {
    await expect(createDeck(db, profileId, '   ', ids)).rejects.toThrow('needs a name');
    await expect(createDeck(db, profileId, 'x'.repeat(65), ids)).rejects.toThrow('at most 64');
  });

  it('updates the deck details', async () => {
    const deck = await createDeck(db, profileId, 'Bleeding Angels', ids);
    await updateDeck(db, deck.id, { status: 'ready', bracketLevel: 3, tags: ['lifegain', ' lifegain ', 'angels'], theorycrafted: true });
    expect(await getDeck(db, deck.id)).toMatchObject({ status: 'ready', bracket_level: 3, tags: '["lifegain","angels"]', theorycrafted: 1 });
    await expect(updateDeck(db, deck.id, { bracketLevel: 6 })).rejects.toThrow('1 to 5');
  });

  it('folds edits into the current revision until a game is played', async () => {
    const deck = await createDeck(db, profileId, 'Till the Grave', ids);
    const first = await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'sol-ring', quantity: 1 }], ids);
    const again = await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'forest', quantity: 30 }], ids);
    expect(again.id).toBe(first.id);
    expect(await listDecks(db, profileId)).toMatchObject([{ revision_number: 1, card_count: 31 }]);
  });

  it('starts a new revision for the first edit after a game, leaving the played one untouched', async () => {
    const deck = await createDeck(db, profileId, 'Marina', ids);
    await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'sol-ring' }, { kind: 'add', printingId: 'island', quantity: 30 }], ids);
    const played = (await currentRevision(db, deck.id))!;
    const [solRing, islands] = await listEntries(db, played.id).then((entries) =>
      ['sol-ring', 'island'].map((id) => entries.find((entry) => entry.printing_id === id)!),
    );
    await playWith(deck.id);

    // Ids from the played revision still work: they are matched to their copies.
    const next = await editDeckList(
      db,
      deck.id,
      [
        { kind: 'remove', entryId: solRing!.id },
        { kind: 'update', entryId: islands!.id, changes: { quantity: 29 } },
        { kind: 'add', printingId: 'arcane-signet' },
      ],
      ids,
    );
    expect(next.number).toBe(2);
    const old = await listEntries(db, played.id);
    expect(old.map((entry) => [entry.printing_id, entry.quantity]).sort()).toEqual([
      ['island', 30],
      ['sol-ring', 1],
    ]);
    const now = await listEntries(db, next.id);
    expect(now.map((entry) => [entry.printing_id, entry.quantity]).sort()).toEqual([
      ['arcane-signet', 1],
      ['island', 29],
    ]);

    // Later edits before the next game stay in revision 2.
    expect((await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'command-tower' }], ids)).number).toBe(2);
  });

  it('drops a revision again when its changes are undone, keeping what changed beside the deck', async () => {
    const deck = await createDeck(db, profileId, 'Second Thoughts', ids);
    const first = await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'sol-ring' }, { kind: 'add', printingId: 'island', quantity: 30 }], ids);
    await playWith(deck.id);
    const solRing = (await listEntries(db, first.id)).find((entry) => entry.printing_id === 'sol-ring')!;
    const second = await editDeckList(db, deck.id, [{ kind: 'update', entryId: solRing.id, changes: { section: 'maybeboard' } }], ids);
    expect(second.number).toBe(2);
    await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'mox', section: 'maybeboard' }], ids);
    const moved = (await listEntries(db, second.id)).find((entry) => entry.printing_id === 'sol-ring')!;

    const back = await editDeckList(db, deck.id, [{ kind: 'update', entryId: moved.id, changes: { section: 'main' } }], ids);
    expect(back.id).toBe(first.id);
    expect((await listRevisions(db, deck.id)).map((revision) => revision.number)).toEqual([1]);
    const now = await listEntries(db, first.id);
    expect(now.map((entry) => [entry.printing_id, entry.quantity, entry.section]).sort()).toEqual([
      ['island', 30, 'main'],
      ['mox', 1, 'maybeboard'],
      ['sol-ring', 1, 'main'],
    ]);
    // The row on screen is still the same row.
    expect(now.some((entry) => entry.id === moved.id)).toBe(true);
  });

  it('drops the revision when a card deleted by accident is added back', async () => {
    const deck = await createDeck(db, profileId, 'Oops', ids);
    const first = await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'sol-ring' }, { kind: 'add', printingId: 'island', quantity: 30 }], ids);
    await playWith(deck.id);
    const solRing = (await listEntries(db, first.id)).find((entry) => entry.printing_id === 'sol-ring')!;
    expect((await editDeckList(db, deck.id, [{ kind: 'remove', entryId: solRing.id }], ids)).number).toBe(2);
    expect((await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'sol-ring' }], ids)).id).toBe(first.id);
    expect(await listRevisions(db, deck.id)).toHaveLength(1);
    expect((await listEntries(db, first.id)).map((entry) => [entry.printing_id, entry.quantity]).sort()).toEqual([['island', 30], ['sol-ring', 1]]);
  });

  it('deletes a revision that was not played, going back to the one before it', async () => {
    const deck = await createDeck(db, profileId, 'Tried It', ids);
    const shown = async (id: string) => (await listEntries(db, id)).map((entry) => [entry.printing_id, entry.quantity, entry.section]).sort();
    const first = await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'sol-ring' }, { kind: 'add', printingId: 'old-idea', section: 'maybeboard' }], ids);
    await expect(deleteRevision(db, deck.id, first.id)).rejects.toThrow('needs a revision');
    await playWith(deck.id);
    const [solRing] = (await listEntries(db, first.id)).filter((entry) => entry.section === 'main');
    const second = await editDeckList(
      db,
      deck.id,
      [
        { kind: 'update', entryId: solRing!.id, changes: { section: 'maybeboard' } },
        { kind: 'add', printingId: 'mox' },
        { kind: 'add', printingId: 'new-idea', section: 'maybeboard' },
      ],
      ids,
    );
    expect([...(await listPlayedRevisions(db, deck.id))]).toEqual([first.id]);
    await expect(deleteRevision(db, deck.id, first.id)).rejects.toThrow('Games were played');

    await deleteRevision(db, deck.id, second.id);
    expect((await listRevisions(db, deck.id)).map((revision) => revision.id)).toEqual([first.id]);
    expect(await shown(first.id)).toEqual([
      ['new-idea', 1, 'maybeboard'],
      ['old-idea', 1, 'maybeboard'],
      ['sol-ring', 1, 'main'],
    ]);
    expect(await listEntries(db, second.id)).toEqual([]);
  });

  it('deletes a revision from the middle without changing the deck or the other numbers', async () => {
    const deck = await createDeck(db, profileId, 'Middle', ids);
    const first = await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'sol-ring' }], ids);
    await playWith(deck.id);
    const second = await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'mox' }], ids);
    const third = (await revertToRevision(db, deck.id, first.id, ids))!;
    const before = await listEntries(db, third.id);
    await deleteRevision(db, deck.id, second.id);
    expect((await listRevisions(db, deck.id)).map((revision) => revision.number)).toEqual([1, 3]);
    expect(await listEntries(db, third.id)).toEqual(before);
  });

  it('reverts to an older list as a new revision, keeping the history and the maybeboard', async () => {
    const deck = await createDeck(db, profileId, 'Back Again', ids);
    const first = await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'sol-ring', commander: true }, { kind: 'add', printingId: 'island', quantity: 30, finish: 'foil' }], ids);
    await playWith(deck.id);
    const rows = await listEntries(db, first.id);
    const solRing = rows.find((entry) => entry.printing_id === 'sol-ring')!;
    const second = await editDeckList(
      db,
      deck.id,
      [
        { kind: 'remove', entryId: solRing.id },
        { kind: 'add', printingId: 'arcane-signet' },
        { kind: 'add', printingId: 'sol-ring', section: 'maybeboard' },
        { kind: 'add', printingId: 'mox', section: 'maybeboard' },
      ],
      ids,
    );
    const shown = async (id: string) => (await listEntries(db, id)).map((entry) => [entry.printing_id, entry.quantity, entry.finish, entry.section, entry.commander]).sort();
    const before = await shown(second.id);

    // The second revision hasn't been played, and is kept all the same.
    const reverted = (await revertToRevision(db, deck.id, first.id, ids))!;
    expect(reverted.number).toBe(3);
    expect(await shown(reverted.id)).toEqual([
      ['island', 30, 'foil', 'main', 0],
      ['mox', 1, 'nonfoil', 'maybeboard', 0],
      ['sol-ring', 1, 'nonfoil', 'main', 1],
    ]);
    expect(await shown(second.id)).toEqual(before);

    // Already the same cards: nothing to do.
    expect(await revertToRevision(db, deck.id, first.id, ids)).toBeNull();
    expect((await currentRevision(db, deck.id))!.id).toBe(reverted.id);
    const other = await createDeck(db, profileId, 'Other', ids);
    await expect(revertToRevision(db, other.id, first.id, ids)).rejects.toThrow();
  });

  it('skips edits that change nothing, so saving an unchanged card keeps the played revision', async () => {
    const deck = await createDeck(db, profileId, 'No Change', ids);
    await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'sol-ring', quantity: 1 }], ids);
    const played = (await currentRevision(db, deck.id))!;
    const [solRing] = await listEntries(db, played.id);
    await playWith(deck.id);

    const unchanged = { quantity: 1, finish: solRing!.finish, commander: false } as const;
    const same = await editDeckList(db, deck.id, [{ kind: 'update', entryId: solRing!.id, changes: unchanged }], ids);
    expect(same.id).toBe(played.id);
    expect((await currentRevision(db, deck.id))!.id).toBe(played.id);

    const next = await editDeckList(db, deck.id, [{ kind: 'update', entryId: solRing!.id, changes: { ...unchanged, quantity: 2 } }], ids);
    expect(next.number).toBe(2);
  });

  it('starts a revision for cards, counts and commanders, not for printings, finishes or tokens', async () => {
    const card = (id: string, oracleId: string) => ({
      id, oracleId, name: oracleId, colors: [], colorIdentity: [], gameChanger: false, set: 'cmm', collectorNumber: '1', language: 'en',
      finishes: ['nonfoil' as const, 'foil' as const], promoTypes: [], typeLine: 'Artifact', manaCost: '', oracleText: '', manaValue: 1,
      commanderLegality: 'legal' as const, images: [], universesBeyond: false,
    });
    await saveCards(db, [card('sol-old', 'sol'), card('sol-new', 'sol'), card('clue', 'clue'), card('signet', 'signet')] as unknown as Parameters<typeof saveCards>[1]);
    const deck = await createDeck(db, profileId, 'Get a Clue', ids);
    await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'sol-old' }, { kind: 'add', printingId: 'signet' }], ids);
    await playWith(deck.id);
    const [sol] = (await listEntries(db, (await currentRevision(db, deck.id))!.id)).filter((entry) => entry.printing_id === 'sol-old');
    const edit = async (...edits: Parameters<typeof editDeckList>[2][number][]) => (await editDeckList(db, deck.id, edits, ids)).number;
    expect(await edit({ kind: 'update', entryId: sol!.id, changes: { printing_id: 'sol-new', finish: 'foil' } })).toBe(1);
    expect(await edit({ kind: 'add', printingId: 'clue', section: 'tokens' })).toBe(1);
    // The same list imported again, replacing what was there.
    expect(await edit({ kind: 'remove', entryId: sol!.id }, { kind: 'add', printingId: 'sol-old' })).toBe(1);
    const [again] = (await listEntries(db, (await currentRevision(db, deck.id))!.id)).filter((entry) => entry.printing_id === 'sol-old');
    expect(await edit({ kind: 'update', entryId: again!.id, changes: { commander: true } })).toBe(2);
    await playWith(deck.id);
    const [signet] = (await listEntries(db, (await currentRevision(db, deck.id))!.id)).filter((entry) => entry.printing_id === 'signet');
    expect(await edit({ kind: 'update', entryId: signet!.id, changes: { quantity: 2 } })).toBe(3);
  });

  it('changes the maybeboard of a played revision in place', async () => {
    const deck = await createDeck(db, profileId, 'Maybe Later', ids);
    await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'sol-ring' }, { kind: 'add', printingId: 'lotus', section: 'maybeboard' }], ids);
    const played = (await currentRevision(db, deck.id))!;
    const lotus = (await listEntries(db, played.id)).find((entry) => entry.printing_id === 'lotus')!;
    await playWith(deck.id);

    expect((await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'mox', section: 'maybeboard' }], ids)).id).toBe(played.id);
    expect((await editDeckList(db, deck.id, [{ kind: 'update', entryId: lotus.id, changes: { quantity: 2 } }], ids)).id).toBe(played.id);
    // Moving a card into the deck changes what was played, so it starts revision 2.
    const next = await editDeckList(db, deck.id, [{ kind: 'update', entryId: lotus.id, changes: { section: 'main' } }], ids);
    expect(next.number).toBe(2);
  });

  it('deletes a deck and everything in it', async () => {
    const deck = await createDeck(db, profileId, 'Go Fish', ids);
    await editDeckList(db, deck.id, [{ kind: 'add', printingId: 'sol-ring' }], ids);
    await playWith(deck.id);
    await deleteDeck(db, deck.id);
    expect(await getDeck(db, deck.id)).toBeNull();
    expect(await db.getAllAsync('SELECT * FROM deck_entry', [])).toEqual([]);
    expect(await db.getAllAsync('SELECT deck_revision_id FROM game_seat', [])).toEqual([{ deck_revision_id: null }]);
  });

  it('finds a card by part of its name in every deck that has it, once per deck', async () => {
    const card = (id: string, oracleId: string, name: string) => ({
      id, oracleId, name, colors: [], colorIdentity: [], gameChanger: false, set: 'cmm', collectorNumber: '1', language: 'en', finishes: ['nonfoil'], promoTypes: [], images: [],
    });
    await saveCards(db, [card('sol-a', 'sol', 'Sol Ring'), card('sol-b', 'sol', 'Sol Ring'), card('clue', 'clue', 'Clue Stone')] as unknown as Parameters<typeof saveCards>[1]);
    const one = await createDeck(db, profileId, 'Alpha', ids);
    const two = await createDeck(db, profileId, 'Beta', ids);
    const three = await createDeck(db, profileId, 'Gamma', ids);
    await editDeckList(db, one.id, [{ kind: 'add', printingId: 'sol-a' }, { kind: 'add', printingId: 'sol-b' }], ids);
    await editDeckList(db, two.id, [{ kind: 'add', printingId: 'sol-b', finish: 'foil' }], ids);
    await editDeckList(db, three.id, [{ kind: 'add', printingId: 'clue' }, { kind: 'add', printingId: 'sol-a', section: 'maybeboard' }], ids);
    const found = await findCardInDecks(db, profileId, 'sol r');
    expect(found).toHaveLength(1);
    expect(found[0]!.decks.map((entry) => [entry.deckName, entry.finish])).toEqual([['Alpha', 'nonfoil'], ['Beta', 'foil']]);
    expect(found[0]!.decks[1]!.printing?.id).toBe('sol-b');
    await db.runAsync("INSERT INTO deck_card_annotation (id, deck_id, oracle_id, statuses) VALUES ('ann', ?, 'sol', '[\"owned\",\"proxy\"]')", [two.id]);
    expect((await findCardInDecks(db, profileId, 'sol'))[0]!.decks.map((entry) => entry.statuses)).toEqual([[], ['owned', 'proxy']]);
    expect((await findOtherDecksWithCard(db, profileId, 'sol', one.id)).map((entry) => entry.deckName)).toEqual(['Beta']);
    expect(await findOtherDecksWithCard(db, profileId, 'clue', three.id)).toEqual([]);
    expect(await findCardInDecks(db, profileId, '%')).toEqual([]);
    expect(await findCardInDecks(db, profileId, '  ')).toEqual([]);
  });
});

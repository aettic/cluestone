/**
 * Your profile and your friends: guest profiles for the other players at the
 * table, each with lightweight opponent decks (a name, commander, bracket and
 * art, never a full list). Linking one to a friend's real deck comes with sync.
 */
import type { SqlDatabase } from './migrate';
import { createDeck, fillColorIdentities } from './decks';
import { isMine } from './shared';
import type { OpponentDeckRow, ProfileRow } from './rows';

export const playerNameLimit = 32;

interface Ids {
  newId: () => string;
  now: () => Date;
}

function cleanName(name: string, limit: number, what: string): string {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) throw new Error(`The ${what} needs a name.`);
  return clean.slice(0, limit);
}

/** Changes the name shown for a profile, yours or a friend's. */
export async function renameProfile(db: SqlDatabase, id: string, name: string, now: () => Date = () => new Date()) {
  await db.runAsync('UPDATE profile SET display_name = ?, updated_at = ? WHERE id = ?', [
    cleanName(name, playerNameLimit, 'player'),
    now().toISOString(),
    id,
  ]);
}

/** Sets a player's picture (a printing id, or null for none) and color (a seat color, or null for none). */
export async function setProfileLook(
  db: SqlDatabase,
  id: string,
  look: { art: string | null; color: string | null },
  now: () => Date = () => new Date(),
) {
  if (look.color !== null && !/^(red|orange|yellow|green|blue|purple|#[0-9a-f]{6})$/.test(look.color)) throw new Error('That color isn’t one a seat can use.');
  await db.runAsync('UPDATE profile SET art = ?, color = ?, updated_at = ? WHERE id = ?', [look.art, look.color, now().toISOString(), id]);
}

/** Your friends, by name. (Not the other players at games others shared with you.) */
export function listFriends(db: SqlDatabase): Promise<ProfileRow[]> {
  return db.getAllAsync<ProfileRow>(
    `SELECT * FROM profile WHERE kind = 'guest' AND removed_at IS NULL AND ${isMine()} ORDER BY display_name COLLATE NOCASE`,
    [],
  );
}

export async function createFriend(db: SqlDatabase, name: string, ids: Ids): Promise<ProfileRow> {
  const timestamp = ids.now().toISOString();
  const profile: ProfileRow = {
    id: ids.newId(),
    account_id: null,
    kind: 'guest',
    display_name: cleanName(name, playerNameLimit, 'player'),
    profile_icon: null,
    art: null,
    color: null,
    removed_at: null,
    owner_id: null,
    linked_account_id: null,
    created_at: timestamp,
    updated_at: timestamp,
  };
  await db.runAsync(
    'INSERT INTO profile (id, account_id, kind, display_name, profile_icon, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [profile.id, null, 'guest', profile.display_name, null, timestamp, timestamp],
  );
  return profile;
}

/** How many saved games a friend played in, and how many decks they have, for the confirmation. */
export async function friendUsage(db: SqlDatabase, id: string): Promise<{ games: number; decks: number }> {
  const games = await db.getFirstAsync<{ n: number }>('SELECT count(DISTINCT game_id) AS n FROM game_seat WHERE profile_id = ?', [id]);
  const decks = await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM opponent_deck WHERE guest_profile_id = ?', [id]);
  return { games: games?.n ?? 0, decks: decks?.n ?? 0 };
}

/**
 * Removes a friend and their decks. A friend who played in saved games is only hidden (their name stays
 * on those games, which keep their record); one who never played is deleted outright.
 */
export async function deleteFriend(db: SqlDatabase, id: string, now: () => Date = () => new Date()) {
  const { games } = await friendUsage(db, id);
  await db.transaction(async (tx) => {
    await tx.runAsync(
      'UPDATE game_seat SET opponent_deck_id = NULL WHERE opponent_deck_id IN (SELECT id FROM opponent_deck WHERE guest_profile_id = ?)',
      [id],
    );
    await tx.runAsync('DELETE FROM opponent_deck WHERE guest_profile_id = ?', [id]);
    if (games > 0) {
      const timestamp = now().toISOString();
      await tx.runAsync("UPDATE profile SET removed_at = ?, updated_at = ? WHERE id = ? AND kind = 'guest'", [timestamp, timestamp, id]);
    } else await tx.runAsync("DELETE FROM profile WHERE id = ? AND kind = 'guest'", [id]);
  });
}

/** Every friend's decks, by deck name. */
export function listOpponentDecks(db: SqlDatabase): Promise<OpponentDeckRow[]> {
  return db.getAllAsync<OpponentDeckRow>(
    `SELECT opponent_deck.* FROM opponent_deck JOIN profile ON profile.id = opponent_deck.guest_profile_id
     WHERE ${isMine()} ORDER BY opponent_deck.name COLLATE NOCASE`,
    [],
  );
}

export interface OpponentDeckFields {
  name: string;
  /** The commander's printing id. */
  commander: string | null;
  /** The partner commander's printing id; null for none. Left out, it's unchanged. */
  partnerCommander?: string | null;
  bracketLevel: number | null;
  /** The printing whose art shows on the deck's tile instead of the commander's; null for the commander's. Left out, it's unchanged. */
  artwork?: string | null;
}

export async function createOpponentDeck(db: SqlDatabase, friendId: string, fields: OpponentDeckFields, ids: Ids): Promise<string> {
  const id = ids.newId();
  const timestamp = ids.now().toISOString();
  await db.runAsync(
    `INSERT INTO opponent_deck (id, guest_profile_id, name, commander, partner_commander, bracket_level, artwork, linked_deck_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
    [
      id,
      friendId,
      cleanName(fields.name, 64, 'deck'),
      fields.commander,
      fields.partnerCommander ?? null,
      fields.bracketLevel,
      fields.artwork ?? null,
      timestamp,
      timestamp,
    ],
  );
  return id;
}

export async function updateOpponentDeck(db: SqlDatabase, id: string, fields: OpponentDeckFields, now: () => Date = () => new Date()) {
  await db.runAsync('UPDATE opponent_deck SET name = ?, commander = ?, bracket_level = ?, updated_at = ? WHERE id = ?', [
    cleanName(fields.name, 64, 'deck'),
    fields.commander,
    fields.bracketLevel,
    now().toISOString(),
    id,
  ]);
  if (fields.artwork !== undefined) await db.runAsync('UPDATE opponent_deck SET artwork = ? WHERE id = ?', [fields.artwork, id]);
  if (fields.partnerCommander !== undefined) {
    await db.runAsync('UPDATE opponent_deck SET partner_commander = ? WHERE id = ?', [fields.partnerCommander, id]);
  }
}

export async function deleteOpponentDeck(db: SqlDatabase, id: string) {
  await db.runAsync('UPDATE game_seat SET opponent_deck_id = NULL WHERE opponent_deck_id = ?', [id]);
  await db.runAsync('DELETE FROM opponent_deck WHERE id = ?', [id]);
}

/**
 * Makes a deck of your own from a friend's-deck shortcut that a friend saved for you: its name, art and
 * bracket, and its commander (or two) as the only cards, to be filled in later. Returns the new deck's id.
 * It's what "I don't have this deck in Cluestone yet" does when matching a shortcut.
 */
export async function createDeckFromShortcut(db: SqlDatabase, shortcutId: string, profileId: string, ids: Ids): Promise<string> {
  const shortcut = await db.getFirstAsync<OpponentDeckRow>('SELECT * FROM opponent_deck WHERE id = ?', [shortcutId]);
  if (!shortcut) throw new Error('That deck is not on this device.');
  const deck = await createDeck(db, profileId, shortcut.name, ids);
  const revision = await db.getFirstAsync<{ id: string }>('SELECT id FROM deck_revision WHERE deck_id = ? AND number = 1', [deck.id]);
  await db.transaction(async (tx) => {
    for (const printing of [shortcut.commander, shortcut.partner_commander]) {
      if (!printing) continue;
      await tx.runAsync(
        `INSERT INTO deck_entry (id, revision_id, printing_id, quantity, finish, section, commander) VALUES (?, ?, ?, 1, 'nonfoil', 'main', 1)`,
        [ids.newId(), revision!.id, printing],
      );
    }
    await tx.runAsync('UPDATE deck SET artwork = ?, bracket_level = ? WHERE id = ?', [shortcut.artwork, shortcut.bracket_level, deck.id]);
  });
  await fillColorIdentities(db);
  return deck.id;
}

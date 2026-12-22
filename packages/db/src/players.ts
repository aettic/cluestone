/**
 * Your profile and your friends: guest profiles for the other players at the
 * table, each with lightweight opponent decks (a name, commander, bracket and
 * art, never a full list). Linking one to a friend's real deck comes with sync.
 */
import type { SqlDatabase } from './migrate';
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

/** Your friends, by name. */
export function listFriends(db: SqlDatabase): Promise<ProfileRow[]> {
  return db.getAllAsync<ProfileRow>("SELECT * FROM profile WHERE kind = 'guest' ORDER BY display_name COLLATE NOCASE", []);
}

export async function createFriend(db: SqlDatabase, name: string, ids: Ids): Promise<ProfileRow> {
  const timestamp = ids.now().toISOString();
  const profile: ProfileRow = {
    id: ids.newId(),
    account_id: null,
    kind: 'guest',
    display_name: cleanName(name, playerNameLimit, 'player'),
    profile_icon: null,
    created_at: timestamp,
    updated_at: timestamp,
  };
  await db.runAsync(
    'INSERT INTO profile (id, account_id, kind, display_name, profile_icon, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [profile.id, null, 'guest', profile.display_name, null, timestamp, timestamp],
  );
  return profile;
}

/** Removes a friend and their decks. A friend with saved games stays, so the game history keeps its players. */
export async function deleteFriend(db: SqlDatabase, id: string) {
  const played = await db.getFirstAsync<{ games: number }>('SELECT count(*) AS games FROM game_seat WHERE profile_id = ?', [id]);
  if (played && played.games > 0) throw new Error('This friend played in saved games, so they stay for the game history.');
  await db.transaction(async (tx) => {
    await tx.runAsync(
      'UPDATE game_seat SET opponent_deck_id = NULL WHERE opponent_deck_id IN (SELECT id FROM opponent_deck WHERE guest_profile_id = ?)',
      [id],
    );
    await tx.runAsync('DELETE FROM opponent_deck WHERE guest_profile_id = ?', [id]);
    await tx.runAsync("DELETE FROM profile WHERE id = ? AND kind = 'guest'", [id]);
  });
}

/** Every friend's decks, by deck name. */
export function listOpponentDecks(db: SqlDatabase): Promise<OpponentDeckRow[]> {
  return db.getAllAsync<OpponentDeckRow>('SELECT * FROM opponent_deck ORDER BY name COLLATE NOCASE', []);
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

/**
 * What belongs to this account when other people's games share the same device database
 * (docs/accounts-and-sync-plan.md, "Shared games and friends"). Without an account none of
 * this changes anything: every row is yours and every game counts.
 *
 * These are pieces of SQL, put inside the queries that need them.
 */
import type { SqlDatabase } from './migrate';

/** The account this device is signed in to; NULL before sign-in, so nothing is "someone else's". */
export const signedInAccount = `(SELECT value FROM sync_state WHERE key = 'sync_user')`;

/** A profile that is yours: made on this device, or by your account. Not another account's friend or account profile. */
export function isMine(profile = 'profile'): string {
  return `(${profile}.owner_id IS NULL OR ${profile}.owner_id = ${signedInAccount})`;
}

/** A profile (a friend entry another account made) that stands for you in their games. */
export function isLinkedToMe(profile = 'profile'): string {
  return `(${profile}.linked_account_id IS NOT NULL AND ${profile}.linked_account_id = ${signedInAccount})`;
}

/**
 * A game that counts in your history and stats: one you recorded, or someone else's that you approved.
 * A game someone else recorded stays out until then.
 */
export function isApproved(game = 'game'): string {
  return `NOT EXISTS (SELECT 1 FROM game_member member WHERE member.game_id = ${game}.id AND member.status = 'pending')`;
}

/** A game waiting for you to approve it. */
export function isPending(game = 'game'): string {
  return `EXISTS (SELECT 1 FROM game_member member WHERE member.game_id = ${game}.id AND member.status = 'pending')`;
}

/**
 * The games of one deck, one row per seat: (deck_id, number, revision_created_at, seat, status, winner_seat).
 * A seat counts when its player is the deck's owner and played one of its revisions, or when it is a
 * friend's-deck shortcut that its player (a friend entry connected to you) matched to this deck.
 * Only approved, finished games. `number` is the revision played; null for a matched shortcut, which
 * doesn't say which list was played.
 */
export const deckSeats = `
  SELECT revision.deck_id AS deck_id, revision.number AS number, revision.created_at AS revision_created_at,
    seat.seat AS seat, game.status AS status, game.winner_seat AS winner_seat
  FROM game_seat seat
  JOIN deck_revision revision ON revision.id = seat.deck_revision_id
  JOIN deck owner ON owner.id = revision.deck_id AND owner.profile_id = seat.profile_id
  JOIN game ON game.id = seat.game_id AND game.status IN ('completed', 'drawn') AND ${isApproved('game')}
  UNION ALL
  SELECT shortcut.linked_deck_id, NULL, NULL, seat.seat, game.status, game.winner_seat
  FROM game_seat seat
  JOIN profile friend ON friend.id = seat.profile_id AND ${isLinkedToMe('friend')}
  JOIN opponent_deck shortcut ON shortcut.id = seat.opponent_deck_id AND shortcut.linked_deck_id IS NOT NULL
  JOIN deck ON deck.id = shortcut.linked_deck_id
  JOIN game ON game.id = seat.game_id AND game.status IN ('completed', 'drawn') AND ${isApproved('game')}
`;

/** Decks friends saved for you that you haven't matched to one of your own yet. */
export async function countUnmatchedShortcuts(db: SqlDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(
    `SELECT count(*) AS n FROM opponent_deck shortcut
     JOIN profile ON profile.id = shortcut.guest_profile_id
     WHERE shortcut.linked_deck_id IS NULL AND profile.linked_account_id = ${signedInAccount}`,
    [],
  );
  return row?.n ?? 0;
}

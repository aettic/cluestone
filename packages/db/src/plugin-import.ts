import type { ImportedGame } from '@cluestone/domain';

import { createFriend, createOpponentDeck } from './players';
import type { SqlDatabase } from './migrate';
import { setGameSeat, setSeatJournal } from './game-history';
import { writeTrackerGame } from './games';

/**
 * Brings games read from the Obsidian plugin's notes (readPluginGames) into the
 * game history.
 *
 * - Your seat is linked to your deck with the same name (letter case and curly
 *   quotes ignored), at its first revision: the plugin didn't keep revisions,
 *   and linking the first one leaves the current list free to change.
 * - Other players become friends, and their decks friends' deck shortcuts,
 *   matched by name or added.
 * - A game already in the history (same id) is skipped, so importing twice
 *   is safe.
 */

export interface PluginImportReport {
  imported: number;
  /** Already in the game history. */
  skipped: number;
  /** Your decks named in the notes that have no deck with that name here. Their games are imported without a deck. */
  missingDecks: string[];
  addedFriends: string[];
  addedOpponentDecks: string[];
}

/** A name for matching: trimmed, lower case, straight quotes, single spaces. */
function key(name: string): string {
  return name.normalize('NFKC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();
}

export async function importPluginGames(
  db: SqlDatabase,
  games: readonly ImportedGame[],
  ids: { newId: () => string; now?: () => Date },
): Promise<PluginImportReport> {
  const now = ids.now ?? (() => new Date());
  const report: PluginImportReport = { imported: 0, skipped: 0, missingDecks: [], addedFriends: [], addedOpponentDecks: [] };
  const self = await db.getFirstAsync<{ id: string }>("SELECT id FROM profile WHERE kind = 'self'", []);
  if (!self) throw new Error('Your profile is not ready yet.');

  const decks = new Map(
    (
      await db.getAllAsync<{ name: string; revision_id: string }>(
        `SELECT deck.name, (SELECT id FROM deck_revision WHERE deck_id = deck.id ORDER BY number LIMIT 1) AS revision_id
         FROM deck WHERE profile_id = ?`,
        [self.id],
      )
    ).map((deck) => [key(deck.name), deck.revision_id]),
  );
  const friends = new Map(
    (await db.getAllAsync<{ id: string; display_name: string }>("SELECT id, display_name FROM profile WHERE kind = 'guest'", [])).map(
      (friend) => [key(friend.display_name), friend.id],
    ),
  );
  const opponentDecks = new Map(
    (await db.getAllAsync<{ id: string; guest_profile_id: string; name: string }>('SELECT id, guest_profile_id, name FROM opponent_deck', [])).map(
      (deck) => [`${deck.guest_profile_id}/${key(deck.name)}`, deck.id],
    ),
  );
  const friendId = async (name: string) => {
    const found = friends.get(key(name));
    if (found) return found;
    const friend = await createFriend(db, name, { newId: ids.newId, now });
    friends.set(key(name), friend.id);
    report.addedFriends.push(friend.display_name);
    return friend.id;
  };
  const opponentDeckId = async (friend: string, player: string, name: string) => {
    const found = opponentDecks.get(`${friend}/${key(name)}`);
    if (found) return found;
    const id = await createOpponentDeck(db, friend, { name, commander: null, bracketLevel: null }, { newId: ids.newId, now });
    opponentDecks.set(`${friend}/${key(name)}`, id);
    report.addedOpponentDecks.push(`${player}: ${name}`);
    return id;
  };

  for (const game of games) {
    if (await db.getFirstAsync<{ id: string }>('SELECT id FROM game WHERE id = ?', [game.id])) {
      report.skipped++;
      continue;
    }
    const seatCount = game.tracker?.seatCount ?? game.seats.length;
    const status = game.ending.kind === 'win' || game.ending.kind === 'loss' ? 'completed' : game.ending.kind === 'draw' ? 'drawn' : 'abandoned';
    const winner = game.ending.kind === 'win' ? game.ending.seat : null;
    const timestamp = now().toISOString();
    await db.execAsync('BEGIN;');
    try {
      if (game.tracker) {
        // The tracker's game, saved as the app saves its own, then dated and given its result.
        const ended = { ...game.tracker, status, ...(winner === null ? {} : { winnerSeat: winner }) } as typeof game.tracker;
        await writeTrackerGame(db, game.id, ended, ids.newId, now());
        await db.runAsync('UPDATE game SET played_on = ?, started_at = NULL, ended_at = NULL WHERE id = ?', [game.playedOn, game.id]);
      } else {
        await db.runAsync(
          `INSERT INTO game (id, played_on, started_at, ended_at, status, winner_seat, starting_life, sync_commander_damage, starting_seat,
             live_state, seat_count, created_at, updated_at)
           VALUES (?, ?, NULL, NULL, ?, ?, 40, 1, 0, NULL, ?, ?, ?)`,
          [game.id, game.playedOn, status, winner, Math.max(2, Math.min(6, seatCount)), timestamp, timestamp],
        );
      }
      for (const [seat, player] of game.seats.entries()) {
        if (seat >= seatCount || !player.player) continue;
        const color = game.tracker?.colors[seat];
        if (player.self) {
          const revision = player.deck ? decks.get(key(player.deck)) : undefined;
          if (player.deck && !revision && !report.missingDecks.includes(player.deck)) report.missingDecks.push(player.deck);
          await setGameSeat(db, game.id, seat, { profileId: self.id }, ids.newId, { color });
          if (revision) await db.runAsync('UPDATE game_seat SET deck_revision_id = ? WHERE game_id = ? AND seat = ?', [revision, game.id, seat]);
          if (game.journal) await setSeatJournal(db, game.id, seat, game.journal);
        } else {
          const friend = await friendId(player.player);
          const deck = player.deck ? await opponentDeckId(friend, player.player, player.deck) : null;
          await setGameSeat(db, game.id, seat, { profileId: friend, opponentDeckId: deck }, ids.newId, { color });
        }
      }
      await db.execAsync('COMMIT;');
      report.imported++;
    } catch (error) {
      await db.execAsync('ROLLBACK;');
      throw error;
    }
  }
  return report;
}

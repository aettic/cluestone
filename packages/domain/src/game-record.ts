/**
 * Wins, losses and win rate, following docs/stats.md.
 * Ported from the plugin's game-log.ts (gameRecord).
 */

/** A seat's result in one game. Anything other than a win or a loss (draw, unfinished, abandoned) is "other". */
export type GameOutcome = 'win' | 'loss' | 'other';

export interface GameRecord {
  /** Every game, including other. */
  played: number;
  wins: number;
  losses: number;
  other: number;
}

export function gameRecord(outcomes: Iterable<GameOutcome>): GameRecord {
  const record: GameRecord = { played: 0, wins: 0, losses: 0, other: 0 };
  for (const outcome of outcomes) {
    record.played++;
    if (outcome === 'win') record.wins++;
    else if (outcome === 'loss') record.losses++;
    else record.other++;
  }
  return record;
}

/**
 * Win rate as a whole percent: wins / (wins + losses). Draws and unfinished
 * games are left out. Undefined when there are no wins or losses.
 */
export function winRate(record: Pick<GameRecord, 'wins' | 'losses'>): number | undefined {
  const decided = record.wins + record.losses;
  return decided === 0 ? undefined : Math.round((record.wins / decided) * 100);
}

/**
 * A seat's outcome in a finished game. In multiplayer a loss means "did not
 * win": one winner, everyone else lost. A completed game with no winner seat
 * is one where the winner wasn't recorded (an imported note that only says
 * "Loss"), so every seat in it lost.
 */
export function seatOutcome(game: { status: string; winnerSeat?: number | null }, seat: number): GameOutcome {
  if (game.status !== 'completed') return 'other';
  return game.winnerSeat === seat ? 'win' : 'loss';
}

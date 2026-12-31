/**
 * The life tracker's rules, following database/game.md.
 *
 * Started from the plugin's life-game.ts and extended for the app:
 * - commander damage is tracked per commander card (a Partner seat has two sources);
 * - a seat is out at 0 life or less, or 21+ damage from one commander, and
 *   comes back in if a correction brings those values back;
 * - out seats are skipped in turn order;
 * - any seat can be made the active player without changing the turn count;
 * - when one or no seats remain, the tracker offers to end the game.
 *
 * Every function is pure: it returns a new game and never changes the one passed in.
 * When nothing changes, the same object is returned, so callers can compare with ===.
 */

export const seatCounts = [2, 3, 4, 5, 6] as const;
export type SeatCount = (typeof seatCounts)[number];

/** The fixed seat palette. */
export const seatColors = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'] as const;
export type SeatColorName = (typeof seatColors)[number];
/** A seat's color: one of the named palette, or a custom #rrggbb picked on the color wheel. */
export type SeatColor = SeatColorName | `#${string}`;
/** True for a named seat color or a #rrggbb value. */
export function isSeatColor(value: unknown): value is SeatColor {
  return typeof value === 'string' && ((seatColors as readonly string[]).includes(value) || /^#[0-9a-f]{6}$/.test(value));
}
/** Seat 1, the device owner's, is blue: more ally than enemy. */
export const defaultSeatColors: readonly SeatColor[] = ['blue', 'red', 'green', 'yellow', 'purple', 'orange'];

export const defaultStartingLife = 40;
/** Damage from one commander that takes a player out. */
export const commanderDamageLimit = 21;

/** Which of a seat's commanders dealt the damage: 0 for the first, 1 for a partner. */
export type CommanderSlot = 0 | 1;

export type GameStatus = 'in_progress' | 'paused' | 'completed' | 'drawn' | 'abandoned';

/** Commander damage received: `damage[receivingSeat][sourceSeat][slot]`. */
export type CommanderDamage = number[][][];

/** The state at the start of a turn, used by Previous Turn, Rewind and replay. */
export interface TurnSnapshot {
  turn: number;
  round: number;
  activeSeat: number;
  life: number[];
  commanderDamage: CommanderDamage;
}

export interface TrackerGame extends TurnSnapshot {
  seatCount: SeatCount;
  startingLife: number;
  syncCommanderDamage: boolean;
  /** Whether turns and rounds are followed (the turn button, round ring and active seat). On by default. */
  turnTracking: boolean;
  startingSeat: number;
  /** Seats whose Partner toggle is on: their two commanders are tracked separately. */
  partner: boolean[];
  colors: SeatColor[];
  /** Snapshots keyed by turn number, from 1 to the current turn. */
  history: Record<number, TurnSnapshot>;
  status: GameStatus;
  winnerSeat?: number;
}

export type Random = () => number;

export interface NewGameOptions {
  seatCount?: SeatCount;
  startingLife?: number;
  syncCommanderDamage?: boolean;
  turnTracking?: boolean;
  /** Leave out to pick a random starting player. */
  startingSeat?: number;
  partner?: boolean[];
  random?: Random;
}

// ---------------------------------------------------------------------------
// Helpers

function copyDamage(damage: CommanderDamage): CommanderDamage {
  return damage.map((row) => row.map((pair) => [...pair]));
}

function takeSnapshot(game: TurnSnapshot): TurnSnapshot {
  return {
    turn: game.turn,
    round: game.round,
    activeSeat: game.activeSeat,
    life: [...game.life],
    commanderDamage: copyDamage(game.commanderDamage),
  };
}

function isSeat(game: Pick<TrackerGame, 'seatCount'>, seat: number): boolean {
  return Number.isInteger(seat) && seat >= 0 && seat < game.seatCount;
}

function isPlaying(game: TrackerGame): boolean {
  return game.status === 'in_progress';
}

/** A whole number from 0 to `count - 1`. */
export function randomIndex(count: number, random: Random = Math.random): number {
  return Math.min(count - 1, Math.floor(random() * count));
}

/** Rolls a die with the given number of sides: 1 to `sides`. */
export function rollDie(sides: number, random: Random = Math.random): number {
  if (!Number.isSafeInteger(sides) || sides < 2) throw new RangeError('A die needs at least 2 sides.');
  return randomIndex(sides, random) + 1;
}

/** Seat numbers in turn order: ascending, as seats are numbered clockwise around the screen (see seatRows). */
export function turnOrder(seatCount: number): number[] {
  return Array.from({ length: seatCount }, (_, index) => index);
}

/**
 * Where the seats sit on the screen: the far row (upside down on a device
 * lying on the table) and the near row, each left to right. Seat 1 is the
 * device owner's, so it is in the near row: at its left end with up to 4
 * players, and in its middle with 5 or 6. The others follow it clockwise.
 */
export function seatRows(seatCount: number): [far: number[], near: number[]] {
  const seats = turnOrder(seatCount);
  const far = Math.floor(seatCount / 2);
  // Seats in the near row to the left of seat 1.
  const left = seatCount >= 5 ? 1 : 0;
  return [seats.slice(left + 1, left + 1 + far), [...seats.slice(0, left + 1).reverse(), ...seats.slice(left + 1 + far).reverse()]];
}

// ---------------------------------------------------------------------------
// Creating a game

export function newGame(options: NewGameOptions = {}): TrackerGame {
  const seatCount = options.seatCount ?? 4;
  const startingLife = options.startingLife ?? defaultStartingLife;
  if (!seatCounts.includes(seatCount)) throw new RangeError('A game has 2 to 6 seats.');
  if (!Number.isSafeInteger(startingLife) || startingLife <= 0) throw new RangeError('Starting life must be a positive whole number.');
  const startingSeat = options.startingSeat ?? randomIndex(seatCount, options.random);
  if (!isSeat({ seatCount }, startingSeat)) throw new RangeError('The starting seat is not at the table.');
  const game: TrackerGame = {
    seatCount,
    startingLife,
    syncCommanderDamage: options.syncCommanderDamage ?? true,
    turnTracking: options.turnTracking ?? true,
    startingSeat,
    activeSeat: startingSeat,
    turn: 1,
    round: 1,
    life: Array<number>(seatCount).fill(startingLife),
    commanderDamage: Array.from({ length: seatCount }, () => Array.from({ length: seatCount }, () => [0, 0])),
    partner: Array.from({ length: seatCount }, (_, seat) => options.partner?.[seat] === true),
    colors: defaultSeatColors.slice(0, seatCount),
    history: {},
    status: 'in_progress',
  };
  game.history[1] = takeSnapshot(game);
  return game;
}

// ---------------------------------------------------------------------------
// Who is still in

/** The most damage a seat has taken from any one commander. */
export function highestCommanderDamage(game: Pick<TrackerGame, 'commanderDamage'>, seat: number): number {
  return Math.max(0, ...(game.commanderDamage[seat] ?? []).flat());
}

/** A seat is out at 0 life or less, or with 21+ damage from one commander. */
export function isSeatOut(game: Pick<TrackerGame, 'life' | 'commanderDamage'>, seat: number): boolean {
  const life = game.life[seat];
  return life === undefined || life <= 0 || highestCommanderDamage(game, seat) >= commanderDamageLimit;
}

export function seatsIn(game: Pick<TrackerGame, 'seatCount' | 'life' | 'commanderDamage'>): number[] {
  return Array.from({ length: game.seatCount }, (_, seat) => seat).filter((seat) => !isSeatOut(game, seat));
}

/**
 * When one or no seats remain in a game that is still being played, the
 * tracker offers to end it: with that seat as the winner, or as a draw when
 * nobody is left. Players confirm, since effects can keep someone in.
 */
export function endingOffer(game: TrackerGame): { winnerSeat?: number } | undefined {
  if (!isPlaying(game)) return undefined;
  const remaining = seatsIn(game);
  if (remaining.length > 1) return undefined;
  return remaining.length === 1 ? { winnerSeat: remaining[0] } : {};
}

// ---------------------------------------------------------------------------
// Changing values

export function changeLife(game: TrackerGame, seat: number, delta: number): TrackerGame {
  const life = game.life[seat];
  if (!isPlaying(game) || life === undefined || delta === 0) return game;
  const next = life + delta;
  if (!Number.isSafeInteger(next)) return game;
  const changed = { ...game, life: [...game.life] };
  changed.life[seat] = next;
  return changed;
}

/** Sets a seat's life to exactly `value`, as typed by hand. */
export function setLife(game: TrackerGame, seat: number, value: number): TrackerGame {
  const life = game.life[seat];
  if (!isPlaying(game) || life === undefined || !Number.isSafeInteger(value) || value === life) return game;
  const changed = { ...game, life: [...game.life] };
  changed.life[seat] = value;
  return changed;
}

/**
 * Sets commander damage to exactly `value` (0 or more), as typed by hand. This is a manual
 * override: life is left alone even while commander damage is synced with life.
 */
export function setCommanderDamage(
  game: TrackerGame,
  receivingSeat: number,
  sourceSeat: number,
  slot: CommanderSlot,
  value: number,
): TrackerGame {
  const before = game.commanderDamage[receivingSeat]?.[sourceSeat]?.[slot];
  if (!isPlaying(game) || before === undefined || receivingSeat === sourceSeat) return game;
  if (slot === 1 && !game.partner[sourceSeat]) return game;
  if (!Number.isSafeInteger(value) || value < 0 || value === before) return game;
  const changed = { ...game, commanderDamage: copyDamage(game.commanderDamage) };
  changed.commanderDamage[receivingSeat]![sourceSeat]![slot] = value;
  return changed;
}

/**
 * Adds (or with a negative delta, corrects) commander damage that `receivingSeat`
 * took from one of `sourceSeat`'s commanders. Damage never goes below 0. While
 * commander damage is synced with life, life moves by the same amount the other way.
 */
export function changeCommanderDamage(
  game: TrackerGame,
  receivingSeat: number,
  sourceSeat: number,
  slot: CommanderSlot,
  delta: number,
): TrackerGame {
  const pair = game.commanderDamage[receivingSeat]?.[sourceSeat];
  const before = pair?.[slot];
  const life = game.life[receivingSeat];
  if (!isPlaying(game) || before === undefined || life === undefined || receivingSeat === sourceSeat) return game;
  if (slot === 1 && !game.partner[sourceSeat]) return game;
  const after = Math.max(0, before + delta);
  const nextLife = game.syncCommanderDamage ? life - (after - before) : life;
  if (after === before || !Number.isSafeInteger(after) || !Number.isSafeInteger(nextLife)) return game;
  const changed = { ...game, life: [...game.life], commanderDamage: copyDamage(game.commanderDamage) };
  changed.commanderDamage[receivingSeat]![sourceSeat]![slot] = after;
  changed.life[receivingSeat] = nextLife;
  return changed;
}

/**
 * Turns a seat's Partner toggle on or off. Turning it off is refused while the
 * seat's second commander has dealt damage, so no recorded damage is lost.
 */
export function setPartner(game: TrackerGame, seat: number, partner: boolean): TrackerGame {
  if (!isSeat(game, seat) || game.partner[seat] === partner) return game;
  if (!partner && game.commanderDamage.some((row) => (row[seat]?.[1] ?? 0) > 0)) return game;
  const changed = { ...game, partner: [...game.partner] };
  changed.partner[seat] = partner;
  return changed;
}

export function setSyncCommanderDamage(game: TrackerGame, sync: boolean): TrackerGame {
  return game.syncCommanderDamage === sync ? game : { ...game, syncCommanderDamage: sync };
}

/** Gives a seat a new color; a seat that already had that color moves to a default color nobody is using, so colors stay unique. */
export function changeSeatColor(game: TrackerGame, seat: number, color: SeatColor): TrackerGame {
  const previous = game.colors[seat];
  if (!previous || previous === color) return game;
  const colors = [...game.colors];
  colors[seat] = color;
  const other = colors.findIndex((existing, index) => index !== seat && existing === color);
  if (other >= 0) {
    // Prefer a free default; the color the seat just gave up is free too, and wins when nothing else is.
    colors[other] = defaultSeatColors.find((candidate) => !colors.includes(candidate)) ?? previous;
  }
  return { ...game, colors };
}

// ---------------------------------------------------------------------------
// Turns

export function setTurnTracking(game: TrackerGame, on: boolean): TrackerGame {
  return game.turnTracking === on ? game : { ...game, turnTracking: on };
}

/** The seat that plays after `seat`, skipping seats that are out (unless everyone is out). */
export function nextSeat(game: TrackerGame, seat = game.activeSeat): number {
  const order = turnOrder(game.seatCount);
  const start = order.indexOf(seat);
  for (let step = 1; step <= order.length; step++) {
    const candidate = order[(start + step) % order.length]!;
    if (!isSeatOut(game, candidate)) return candidate;
  }
  return order[(start + 1) % order.length]!;
}

/** Where a seat falls in the round, counting from the starting seat (0 for the starting seat). */
function roundPosition(game: TrackerGame, seat: number): number {
  const order = turnOrder(game.seatCount);
  return (order.indexOf(seat) - order.indexOf(game.startingSeat) + order.length) % order.length;
}

/** Whether a seat has already had its turn this round, or is the one playing now. Used for the round ring. */
export function hasPlayedThisRound(game: TrackerGame, seat: number): boolean {
  return roundPosition(game, seat) <= roundPosition(game, game.activeSeat);
}

/**
 * Moves to the next turn. A new round starts when play passes the starting
 * seat's place in the order. An extra turn keeps the same player and round.
 */
export function advanceTurn(game: TrackerGame, options: { extra?: boolean } = {}): TrackerGame {
  if (!isPlaying(game)) return game;
  let { activeSeat, round } = game;
  if (!options.extra) {
    activeSeat = nextSeat(game);
    if (roundPosition(game, activeSeat) <= roundPosition(game, game.activeSeat)) round++;
  }
  const changed: TrackerGame = { ...game, activeSeat, round, turn: game.turn + 1, history: { ...game.history } };
  changed.history[changed.turn] = takeSnapshot(changed);
  return changed;
}

/** Makes any seat the active player without changing the turn or round count. */
export function setActiveSeat(game: TrackerGame, seat: number): TrackerGame {
  if (!isPlaying(game) || !isSeat(game, seat) || game.activeSeat === seat) return game;
  const current = game.history[game.turn];
  const history = current ? { ...game.history, [game.turn]: { ...current, activeSeat: seat } } : game.history;
  return { ...game, activeSeat: seat, history };
}

/** Changes who goes first. Only before the first turn has passed. */
export function setStartingSeat(game: TrackerGame, seat: number): TrackerGame {
  if (!isPlaying(game) || !isSeat(game, seat) || game.turn !== 1 || game.startingSeat === seat) return game;
  const changed = { ...game, startingSeat: seat, activeSeat: seat };
  return { ...changed, history: { 1: takeSnapshot(changed) } };
}

/** The saved state at the start of a turn, for reviewing before rewinding. */
export function snapshotAt(game: TrackerGame, turn: number): TurnSnapshot | undefined {
  const snapshot = game.history[turn];
  return snapshot ? takeSnapshot(snapshot) : undefined;
}

/**
 * Restores the game to the start of an earlier turn and forgets the turns after it.
 * A seat whose second commander has damage in that snapshot gets its Partner toggle back on.
 */
export function rewindTo(game: TrackerGame, turn: number): TrackerGame {
  const target = game.history[turn];
  if (!isPlaying(game) || !target || turn >= game.turn) return game;
  const history: Record<number, TurnSnapshot> = {};
  for (let kept = 1; kept <= turn; kept++) {
    const snapshot = game.history[kept];
    if (snapshot) history[kept] = snapshot;
  }
  const partner = game.partner.map((on, seat) => on || target.commanderDamage.some((row) => (row[seat]?.[1] ?? 0) > 0));
  return { ...game, ...takeSnapshot(target), partner, history };
}

/** The Rewind clock: one lap is at most 12 positions, so a long game winds around more than once. */
const rewindLapPositions = 12;

/** Degrees between two neighboring turns on the Rewind clock. Under 12 turns they spread evenly around it. */
export function rewindStep(turns: number): number {
  return turns >= rewindLapPositions ? 360 / rewindLapPositions : 360 / Math.max(1, turns);
}

/** How far the Rewind clock's hand can wind back, in degrees (counter-clockwise from Now at 12). */
export function rewindMaxAngle(turns: number): number {
  return Math.max(0, turns - 1) * rewindStep(turns);
}

/**
 * The numbers on the Rewind clock while the hand is `selectedBack` turns before now. Each position
 * (counter-clockwise from 12) shows the turn in the same lap as the hand, or the last one before it if
 * that lap runs short. `angle` is clockwise degrees from the top.
 */
export function rewindLabels(turns: number, selectedBack: number): { back: number; turn: number; angle: number }[] {
  const step = rewindStep(turns);
  const positions = Math.min(turns, rewindLapPositions);
  const lap = Math.floor(selectedBack / rewindLapPositions);
  return Array.from({ length: positions }, (_, position) => {
    let back = lap * rewindLapPositions + position;
    if (back > turns - 1) back -= rewindLapPositions;
    return { back, turn: turns - back, angle: (360 - position * step) % 360 };
  });
}

/** Previous Turn: an undo that goes back to the start of the turn before this one. */
export function previousTurn(game: TrackerGame): TrackerGame {
  return rewindTo(game, game.turn - 1);
}

// ---------------------------------------------------------------------------
// Pausing and ending

export function pauseGame(game: TrackerGame): TrackerGame {
  return game.status === 'in_progress' ? { ...game, status: 'paused' } : game;
}

export function resumeGame(game: TrackerGame): TrackerGame {
  return game.status === 'paused' ? { ...game, status: 'in_progress' } : game;
}

export type GameEnding = { kind: 'win'; seat: number } | { kind: 'draw' } | { kind: 'abandon' };

/**
 * Ends the game. A win can go to any seat, including one that is out, for
 * alternate win conditions. A game has one winner and everyone else lost.
 */
export function endGame(game: TrackerGame, ending: GameEnding): TrackerGame {
  if (game.status !== 'in_progress' && game.status !== 'paused') return game;
  const { winnerSeat: _previousWinner, ...rest } = game;
  switch (ending.kind) {
    case 'win':
      if (!isSeat(game, ending.seat)) return game;
      return { ...rest, status: 'completed', winnerSeat: ending.seat };
    case 'draw':
      return { ...rest, status: 'drawn' };
    case 'abandon':
      return { ...rest, status: 'abandoned' };
  }
}

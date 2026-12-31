/**
 * Reads a life tracker game saved by the Obsidian plugin and converts it to the
 * app's tracker shape. Ported from the plugin's restoreLifeGame (life-game.ts),
 * including its support for the older 4-player `rounds` format.
 *
 * Differences from the app's tracker that the conversion fills in:
 * - the plugin tracked one commander per seat, so all damage goes to slot 0
 *   and every Partner toggle starts off;
 * - older plugin snapshots have no commander damage; they take the game's
 *   current damage, which is what the plugin's own Previous Turn kept;
 * - the plugin did not record game status, so the game is in progress.
 */
import {
  type CommanderDamage,
  type SeatColor,
  type SeatColorName,
  type SeatCount,
  type TrackerGame,
  type TurnSnapshot,
  defaultSeatColors,
  defaultStartingLife,
  seatColors,
} from './tracker';

interface PluginSnapshot {
  round: number;
  player: number;
  life: number[];
  damage?: number[][];
}

/** The plugin's saved shape (life-game.ts). */
export interface PluginLifeGame extends PluginSnapshot {
  startingPlayer: number;
  turn: number;
  damage: number[][];
  colors: SeatColor[];
  history: Partial<Record<number, PluginSnapshot>>;
}

export interface PluginLifeSettings {
  startingLife: number;
  syncCommanderDamage: boolean;
}

/** The plugin's settings reader. Note the plugin defaulted sync to off; the app defaults it to on. */
export function readPluginLifeSettings(value: unknown): PluginLifeSettings {
  const settings = value && typeof value === 'object' ? (value as Partial<PluginLifeSettings>) : {};
  const { startingLife } = settings;
  return {
    startingLife:
      typeof startingLife === 'number' && Number.isSafeInteger(startingLife) && startingLife > 0 ? startingLife : defaultStartingLife,
    syncCommanderDamage: settings.syncCommanderDamage === true,
  };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isTotals(value: unknown, count: number): value is number[] {
  return Array.isArray(value) && value.length === count && value.every(Number.isSafeInteger);
}

function isDamage(value: unknown, count: number): value is number[][] {
  return Array.isArray(value) && value.length === count && value.every((row) => isTotals(row, count));
}

/** Validates a saved plugin game. Returns undefined when it cannot be read. */
export function readPluginLifeGame(value: unknown): PluginLifeGame | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const game = value as Partial<PluginLifeGame> & { rounds?: { round: number; turn: number; life: number[] }[] };
  const { life, damage, startingPlayer, turn } = game;
  const count = Array.isArray(life) ? life.length : 0;
  const isSeat = (seat: unknown): seat is number =>
    typeof seat === 'number' && Number.isInteger(seat) && seat >= 0 && seat < count;
  if (
    count < 2 || count > 6 || !isTotals(life, count) || !isDamage(damage, count) || !isSeat(startingPlayer)
    || typeof turn !== 'number' || !Number.isSafeInteger(turn) || turn < 1
  ) return undefined;
  const savedColors: unknown[] = Array.isArray(game.colors) ? game.colors : [];
  const used = new Set<SeatColor>();
  const uniqueColors = Array.from({ length: count }, (_, seat) => {
    const color = savedColors[seat];
    if (!seatColors.includes(color as SeatColorName) || used.has(color as SeatColor)) return undefined;
    used.add(color as SeatColor);
    return color as SeatColor;
  });
  const available = defaultSeatColors.filter((color) => !used.has(color));
  const colors = uniqueColors.map((color) => color ?? available.shift()!);
  if (
    game.history && typeof game.history === 'object' && isSeat(game.player)
    && typeof game.round === 'number' && Number.isSafeInteger(game.round) && game.round >= 1
    && Object.values(game.history).every(
      (entry) => entry && isSeat(entry.player) && Number.isSafeInteger(entry.round) && entry.round >= 1
        && isTotals(entry.life, count) && (entry.damage === undefined || isDamage(entry.damage, count)),
    )
  ) {
    return clone({ life, damage, colors, startingPlayer, turn, player: game.player, round: game.round, history: game.history });
  }
  if (count !== 4 || !Array.isArray(game.rounds)) return undefined;
  // The plugin numbered its 4 seats left to right in both rows, so play went 1, 2, 4, 3.
  const seats = [0, 1, 3, 2];
  const history: PluginLifeGame['history'] = {};
  for (const entry of game.rounds) {
    if (
      entry && Number.isSafeInteger(entry.turn) && entry.turn > 0 && entry.turn <= turn
      && Number.isSafeInteger(entry.round) && entry.round >= 1 && isTotals(entry.life, count)
    ) {
      history[entry.turn] = { round: entry.round, player: startingPlayer, life: [...entry.life] };
    }
  }
  return clone({
    life, damage, colors, startingPlayer, turn, history,
    player: seats[(seats.indexOf(startingPlayer) + turn - 1) % count] ?? startingPlayer,
    round: Math.floor((turn - 1) / count) + 1,
  });
}

function toSlots(damage: number[][]): CommanderDamage {
  return damage.map((row) => row.map((amount) => [amount, 0]));
}

/** Converts a saved plugin game (see readPluginLifeGame) to the app's tracker game. */
export function fromPluginLifeGame(value: unknown, settings: unknown = {}): TrackerGame | undefined {
  const game = readPluginLifeGame(value);
  if (!game) return undefined;
  const { startingLife, syncCommanderDamage } = readPluginLifeSettings(settings);
  const commanderDamage = toSlots(game.damage);
  const history: Record<number, TurnSnapshot> = {};
  for (const [key, entry] of Object.entries(game.history)) {
    const turn = Number(key);
    if (!entry || !Number.isSafeInteger(turn) || turn < 1 || turn > game.turn) continue;
    history[turn] = {
      turn,
      round: entry.round,
      activeSeat: entry.player,
      life: [...entry.life],
      commanderDamage: entry.damage ? toSlots(entry.damage) : toSlots(game.damage),
    };
  }
  const seatCount = game.life.length as SeatCount;
  return {
    seatCount,
    startingLife,
    syncCommanderDamage,
    turnTracking: true,
    startingSeat: game.startingPlayer,
    activeSeat: game.player,
    turn: game.turn,
    round: game.round,
    life: [...game.life],
    commanderDamage,
    partner: Array<boolean>(seatCount).fill(false),
    colors: game.colors,
    history,
    status: 'in_progress',
  };
}

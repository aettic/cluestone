import { describe, expect, it } from 'vitest';

import { fromPluginLifeGame, previousTurn, readPluginLifeGame, readPluginLifeSettings } from '../src';

const zero = [
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
];

describe('readPluginLifeSettings', () => {
  it('falls back to 40 life and the plugin default of no sync', () => {
    expect(readPluginLifeSettings(undefined)).toEqual({ startingLife: 40, syncCommanderDamage: false });
    expect(readPluginLifeSettings({ startingLife: 20, syncCommanderDamage: true })).toEqual({
      startingLife: 20,
      syncCommanderDamage: true,
    });
    expect(readPluginLifeSettings({ startingLife: -1 }).startingLife).toBe(40);
  });
});

describe('readPluginLifeGame', () => {
  it('rejects data it cannot read', () => {
    expect(readPluginLifeGame(null)).toBeUndefined();
    expect(readPluginLifeGame({ life: [40], damage: [[0]], startingPlayer: 0, turn: 1 })).toBeUndefined();
    expect(readPluginLifeGame({ life: [40, 40], damage: zero, startingPlayer: 0, turn: 1 })).toBeUndefined();
  });

  it('repairs duplicate or unknown colors', () => {
    const game = readPluginLifeGame({
      life: [40, 40, 40, 40], damage: zero, startingPlayer: 0, turn: 1, player: 0, round: 1,
      colors: ['red', 'red', 'pink', 'blue'], history: { 1: { round: 1, player: 0, life: [40, 40, 40, 40] } },
    });
    expect(game?.colors).toEqual(['red', 'green', 'yellow', 'blue']);
  });

  it('reads the older 4-player rounds format', () => {
    const game = readPluginLifeGame({
      life: [30, 40, 40, 40], damage: zero, startingPlayer: 1, turn: 3,
      rounds: [{ round: 1, turn: 1, life: [40, 40, 40, 40] }, { round: 1, turn: 2, life: [35, 40, 40, 40] }],
    });
    expect(game).toMatchObject({ player: 2, round: 1 });
    expect(Object.keys(game!.history)).toEqual(['1', '2']);
  });
});

describe('fromPluginLifeGame', () => {
  const saved = {
    life: [33, 40, 40, 40],
    damage: [
      [0, 7, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    colors: ['red', 'blue', 'green', 'yellow'],
    startingPlayer: 0,
    player: 1,
    round: 1,
    turn: 2,
    history: {
      1: { round: 1, player: 0, life: [40, 40, 40, 40] },
      2: { round: 1, player: 1, life: [33, 40, 40, 40], damage: [[0, 7, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]] },
    },
  };

  it('converts damage to per-commander slots and keeps settings', () => {
    const game = fromPluginLifeGame(saved, { startingLife: 40, syncCommanderDamage: true });
    expect(game).toMatchObject({ seatCount: 4, activeSeat: 1, turn: 2, syncCommanderDamage: true, status: 'in_progress' });
    expect(game!.commanderDamage[0]![1]).toEqual([7, 0]);
    expect(game!.partner).toEqual([false, false, false, false]);
    expect(game!.history[2]?.commanderDamage[0]![1]).toEqual([7, 0]);
  });

  it('gives old snapshots without damage the current damage, as the plugin did', () => {
    const game = fromPluginLifeGame(saved);
    expect(game!.history[1]?.commanderDamage[0]![1]).toEqual([7, 0]);
    expect(previousTurn(game!)).toMatchObject({ turn: 1, activeSeat: 0, life: [40, 40, 40, 40] });
  });

  it('returns undefined for unreadable data', () => {
    expect(fromPluginLifeGame({})).toBeUndefined();
  });
});

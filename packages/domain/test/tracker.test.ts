import { describe, expect, it } from 'vitest';

import {
  type TrackerGame,
  advanceTurn,
  changeCommanderDamage,
  changeLife,
  changeSeatColor,
  endGame,
  endingOffer,
  isSeatOut,
  newGame,
  nextSeat,
  pauseGame,
  previousTurn,
  resumeGame,
  rewindLabels,
  rewindMaxAngle,
  rewindStep,
  rewindTo,
  rollDie,
  seatsIn,
  setActiveSeat,
  setCommanderDamage,
  setLife,
  setPartner,
  setStartingSeat,
  setSyncCommanderDamage,
  setTurnTracking,
  snapshotAt,
  seatRows,
  turnOrder,
} from '../src';

function game(options: Parameters<typeof newGame>[0] = {}): TrackerGame {
  return newGame({ seatCount: 4, startingSeat: 0, ...options });
}

function turns(start: TrackerGame, count: number): TrackerGame {
  let current = start;
  for (let index = 0; index < count; index++) current = advanceTurn(current);
  return current;
}

describe('newGame', () => {
  it('starts every seat at the starting life with no damage', () => {
    const created = newGame({ seatCount: 3, startingLife: 30, startingSeat: 1 });
    expect(created.life).toEqual([30, 30, 30]);
    expect(created.commanderDamage).toEqual([
      [[0, 0], [0, 0], [0, 0]],
      [[0, 0], [0, 0], [0, 0]],
      [[0, 0], [0, 0], [0, 0]],
    ]);
    expect(created).toMatchObject({ turn: 1, round: 1, activeSeat: 1, startingSeat: 1, status: 'in_progress' });
    expect(created.colors).toEqual(['blue', 'red', 'green']);
    expect(created.history[1]).toMatchObject({ turn: 1, activeSeat: 1, life: [30, 30, 30] });
  });

  it('defaults to 40 life, synced commander damage and a random starting seat', () => {
    const created = newGame({ seatCount: 6, random: () => 0.99 });
    expect(created.startingLife).toBe(40);
    expect(created.syncCommanderDamage).toBe(true);
    expect(created.startingSeat).toBe(5);
  });

  it('rejects impossible tables', () => {
    expect(() => newGame({ seatCount: 7 as never })).toThrow();
    expect(() => newGame({ startingLife: 0 })).toThrow();
    expect(() => newGame({ seatCount: 2, startingSeat: 2 })).toThrow();
  });
});

describe('turn order', () => {
  it('goes up by seat number', () => {
    expect(turnOrder(4)).toEqual([0, 1, 2, 3]);
  });

  it('seats player 1 in the near row and the rest clockwise from there', () => {
    expect(seatRows(2)).toEqual([[1], [0]]);
    expect(seatRows(3)).toEqual([[1], [0, 2]]);
    expect(seatRows(4)).toEqual([[1, 2], [0, 3]]);
    expect(seatRows(5)).toEqual([[2, 3], [1, 0, 4]]);
    expect(seatRows(6)).toEqual([[2, 3, 4], [1, 0, 5]]);
  });

  it('advances the player and starts a new round after the last seat', () => {
    const start = game();
    expect(turns(start, 1)).toMatchObject({ turn: 2, round: 1, activeSeat: 1 });
    expect(turns(start, 3)).toMatchObject({ turn: 4, round: 1, activeSeat: 3 });
    expect(turns(start, 4)).toMatchObject({ turn: 5, round: 2, activeSeat: 0 });
  });

  it('counts rounds from a starting seat in the middle of the order', () => {
    const start = game({ startingSeat: 3 });
    expect(turns(start, 3)).toMatchObject({ round: 1, activeSeat: 2 });
    expect(turns(start, 4)).toMatchObject({ round: 2, activeSeat: 3 });
  });

  it('keeps the player and round for an extra turn', () => {
    const extra = advanceTurn(game(), { extra: true });
    expect(extra).toMatchObject({ turn: 2, round: 1, activeSeat: 0 });
    expect(extra.history[2]).toMatchObject({ turn: 2, activeSeat: 0 });
  });

  it('skips seats that are out', () => {
    const start = changeLife(game(), 1, -40);
    expect(nextSeat(start)).toBe(2);
    expect(advanceTurn(start).activeSeat).toBe(2);
  });

  it('still starts a new round when the starting seat is out', () => {
    let current = changeLife(game(), 0, -40);
    current = turns(current, 3);
    expect(current).toMatchObject({ activeSeat: 3, round: 1 });
    current = advanceTurn(current);
    expect(current).toMatchObject({ activeSeat: 1, round: 2 });
  });
});

describe('life and commander damage', () => {
  it('changes life and leaves the original game alone', () => {
    const start = game();
    const changed = changeLife(start, 2, -5);
    expect(changed.life).toEqual([40, 40, 35, 40]);
    expect(start.life).toEqual([40, 40, 40, 40]);
    expect(changeLife(start, 9, 1)).toBe(start);
    expect(changeLife(start, 0, 0)).toBe(start);
  });

  it('syncs commander damage with life by default, including corrections', () => {
    let current = changeCommanderDamage(game(), 0, 1, 0, 6);
    expect(current.commanderDamage[0]![1]).toEqual([6, 0]);
    expect(current.life[0]).toBe(34);
    current = changeCommanderDamage(current, 0, 1, 0, -2);
    expect(current.commanderDamage[0]![1]).toEqual([4, 0]);
    expect(current.life[0]).toBe(36);
  });

  it('never takes damage below 0, and the correction only returns what was taken', () => {
    const current = changeCommanderDamage(changeCommanderDamage(game(), 0, 1, 0, 3), 0, 1, 0, -10);
    expect(current.commanderDamage[0]![1]).toEqual([0, 0]);
    expect(current.life[0]).toBe(40);
  });

  it('leaves life alone when sync is off', () => {
    const current = changeCommanderDamage(setSyncCommanderDamage(game(), false), 0, 1, 0, 6);
    expect(current.life[0]).toBe(40);
    expect(current.commanderDamage[0]![1]).toEqual([6, 0]);
  });

  it('ignores damage from yourself and from a partner slot that is off', () => {
    const start = game();
    expect(changeCommanderDamage(start, 1, 1, 0, 3)).toBe(start);
    expect(changeCommanderDamage(start, 0, 1, 1, 3)).toBe(start);
  });

  it('tracks partner commanders as separate sources', () => {
    let current = setPartner(game(), 1, true);
    current = changeCommanderDamage(current, 0, 1, 0, 15);
    current = changeCommanderDamage(current, 0, 1, 1, 15);
    expect(current.commanderDamage[0]![1]).toEqual([15, 15]);
    expect(current.life[0]).toBe(10);
    expect(isSeatOut(current, 0)).toBe(false);
  });

  it('refuses to turn Partner off while the second commander has dealt damage', () => {
    let current = setPartner(game(), 1, true);
    current = changeCommanderDamage(current, 0, 1, 1, 2);
    expect(setPartner(current, 1, false)).toBe(current);
    current = changeCommanderDamage(current, 0, 1, 1, -2);
    expect(setPartner(current, 1, false).partner[1]).toBe(false);
  });
});

describe('who is out', () => {
  it('greys out at 0 life or less', () => {
    const current = changeLife(game(), 0, -40);
    expect(isSeatOut(current, 0)).toBe(true);
    expect(seatsIn(current)).toEqual([1, 2, 3]);
  });

  it('greys out at 21 damage from one commander, whatever the life total', () => {
    const current = changeCommanderDamage(setSyncCommanderDamage(game(), false), 0, 1, 0, 21);
    expect(current.life[0]).toBe(40);
    expect(isSeatOut(current, 0)).toBe(true);
  });

  it('comes back in when a correction brings the values back', () => {
    let current = changeLife(game(), 0, -40);
    current = changeLife(current, 0, 1);
    expect(isSeatOut(current, 0)).toBe(false);
  });

  it('offers to end the game when one or no seats remain', () => {
    let current = newGame({ seatCount: 3, startingSeat: 0 });
    expect(endingOffer(current)).toBeUndefined();
    current = changeLife(changeLife(current, 0, -40), 1, -40);
    expect(endingOffer(current)).toEqual({ winnerSeat: 2 });
    current = changeLife(current, 2, -40);
    expect(endingOffer(current)).toEqual({});
    expect(endingOffer(endGame(current, { kind: 'draw' }))).toBeUndefined();
  });
});

describe('active and starting player', () => {
  it('makes any seat active without changing the turn or round', () => {
    const current = setActiveSeat(turns(game(), 2), 0);
    expect(current).toMatchObject({ turn: 3, round: 1, activeSeat: 0 });
    expect(current.history[3]?.activeSeat).toBe(0);
    expect(advanceTurn(current)).toMatchObject({ activeSeat: 1, round: 1 });
  });

  it('changes the starting seat only before the first turn passes', () => {
    const start = setStartingSeat(game(), 2);
    expect(start).toMatchObject({ startingSeat: 2, activeSeat: 2 });
    expect(start.history[1]?.activeSeat).toBe(2);
    const later = advanceTurn(start);
    expect(setStartingSeat(later, 0)).toBe(later);
  });
});

describe('Previous Turn and Rewind', () => {
  it('goes back to the start of the previous turn', () => {
    let current = changeLife(game(), 0, -3);
    current = advanceTurn(current);
    current = changeLife(current, 1, -7);
    current = advanceTurn(current);
    const back = previousTurn(current);
    expect(back).toMatchObject({ turn: 2, round: 1, activeSeat: 1, life: [37, 40, 40, 40] });
    expect(back.history[3]).toBeUndefined();
  });

  it('does nothing on the first turn', () => {
    const start = game();
    expect(previousTurn(start)).toBe(start);
  });

  it('restores commander damage and lets you review a turn before rewinding', () => {
    let current = advanceTurn(changeCommanderDamage(game(), 2, 0, 0, 5));
    current = advanceTurn(changeCommanderDamage(current, 2, 0, 0, 5));
    expect(snapshotAt(current, 2)?.commanderDamage[2]![0]).toEqual([5, 0]);
    const rewound = rewindTo(current, 2);
    expect(rewound.commanderDamage[2]![0]).toEqual([5, 0]);
    expect(rewound.life[2]).toBe(35);
    expect(Object.keys(rewound.history)).toEqual(['1', '2']);
    expect(rewindTo(current, 3)).toBe(current);
    expect(rewindTo(current, 99)).toBe(current);
  });

  it('turns Partner back on if the restored turn has partner damage', () => {
    let current = setPartner(game(), 1, true);
    current = advanceTurn(changeCommanderDamage(current, 0, 1, 1, 4));
    current = changeCommanderDamage(current, 0, 1, 1, -4);
    current = advanceTurn(setPartner(current, 1, false));
    expect(current.partner[1]).toBe(false);
    expect(rewindTo(current, 2).partner[1]).toBe(true);
  });
});

describe('ending, pausing and colors', () => {
  it('records a winner, a draw or an abandoned game', () => {
    const start = game();
    expect(endGame(start, { kind: 'win', seat: 3 })).toMatchObject({ status: 'completed', winnerSeat: 3 });
    expect(endGame(start, { kind: 'draw' })).toMatchObject({ status: 'drawn' });
    expect(endGame(start, { kind: 'abandon' }).status).toBe('abandoned');
    expect(endGame(start, { kind: 'win', seat: 8 })).toBe(start);
  });

  it('freezes a finished or paused game', () => {
    const done = endGame(game(), { kind: 'draw' });
    expect(changeLife(done, 0, -1)).toBe(done);
    expect(advanceTurn(done)).toBe(done);
    expect(endGame(done, { kind: 'abandon' })).toBe(done);
    const paused = pauseGame(game());
    expect(paused.status).toBe('paused');
    expect(changeLife(paused, 0, -1)).toBe(paused);
    expect(resumeGame(paused).status).toBe('in_progress');
    expect(endGame(paused, { kind: 'win', seat: 0 }).status).toBe('completed');
  });

  it('moves a seat that had the chosen color to a free default, so colors stay unique', () => {
    // The bumped seat takes the first default nobody uses (blue, now that seat 0 left it).
    expect(changeSeatColor(game(), 0, 'red').colors).toEqual(['red', 'blue', 'green', 'yellow']);
    expect(changeSeatColor(game(), 0, 'orange').colors).toEqual(['orange', 'red', 'green', 'yellow']);
    expect(changeSeatColor(game(), 0, 'green').colors).toEqual(['green', 'red', 'blue', 'yellow']);
    expect(changeSeatColor(game(), 3, 'blue').colors).toEqual(['yellow', 'red', 'green', 'blue']);
    expect(changeSeatColor(game(), 0, '#123456').colors).toEqual(['#123456', 'red', 'green', 'yellow']);
  });
});

describe('rollDie', () => {
  it('rolls 1 to the number of sides', () => {
    expect(rollDie(20, () => 0)).toBe(1);
    expect(rollDie(20, () => 0.999999)).toBe(20);
    expect(rollDie(6, () => 0.5)).toBe(4);
    expect(() => rollDie(1)).toThrow();
  });
});

describe('Rewind clock', () => {
  it('spreads fewer than 12 turns evenly with the current turn at 12', () => {
    expect(rewindStep(4)).toBe(90);
    expect(rewindLabels(4, 0).map((label) => [label.turn, label.angle])).toEqual([
      [4, 0],
      [3, 270],
      [2, 180],
      [1, 90],
    ]);
    expect(rewindMaxAngle(4)).toBe(270);
  });

  it('locks 12 or more turns to the hours and winds past a lap', () => {
    expect(rewindStep(15)).toBe(30);
    expect(rewindMaxAngle(15)).toBe(420);
    // Turns 15 down to 4 fill the first lap; the second shows 3, 2 and 1 and keeps the rest.
    expect(rewindLabels(15, 0).find((label) => label.angle === 0)?.turn).toBe(15);
    const second = rewindLabels(15, 13);
    expect(second.find((label) => label.angle === 0)?.turn).toBe(3);
    expect(second.find((label) => label.turn === 1)?.angle).toBe(300);
    expect(second.find((label) => label.angle === 270)?.turn).toBe(12);
  });
});

describe('manual entry', () => {
  it('sets life exactly', () => {
    expect(setLife(newGame(), 0, 7).life[0]).toBe(7);
    expect(setLife(newGame(), 0, -3).life[0]).toBe(-3);
  });

  it('overrides commander damage without moving life, even when synced', () => {
    const start = newGame();
    expect(start.syncCommanderDamage).toBe(true);
    const current = setCommanderDamage(start, 0, 1, 0, 9);
    expect(current.commanderDamage[0]![1]![0]).toBe(9);
    expect(current.life[0]).toBe(start.life[0]);
    expect(setCommanderDamage(current, 0, 1, 0, -1)).toBe(current);
  });
});

describe('turn tracking', () => {
  it('is on for new games and can be turned off', () => {
    const created = newGame({ seatCount: 4, startingSeat: 0 });
    expect(created.turnTracking).toBe(true);
    expect(newGame({ turnTracking: false }).turnTracking).toBe(false);
    expect(setTurnTracking(created, false).turnTracking).toBe(false);
  });
});

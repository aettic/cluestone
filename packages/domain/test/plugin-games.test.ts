import { describe, expect, it } from 'vitest';

import { plainLinks, readPluginGames, stableId } from '../src';

const history = (game: Record<string, unknown>) => `# Game tracker history\n\n2026-12-10 · Loss\n\n\`\`\`json\n${JSON.stringify(game, null, 2)}\n\`\`\`\n`;

const tracked = {
  version: 1,
  date: '2026-12-10',
  result: 'Loss',
  ownSeat: 1,
  outcome: 0,
  seats: [
    { player: 'Amy', deck: 'Gorma', path: 'Cluestone/Opponents/Amy/Gorma.md', life: 98 },
    { player: 'Taylor', deck: "The Fool's Journey", path: "Cluestone/Deck/The Fool's Journey/Decklist.md", life: -2 },
  ],
  startingPlayer: 1,
  player: 1,
  round: 2,
  turn: 3,
  life: [98, -2],
  damage: [
    [0, 0],
    [8, 0],
  ],
  colors: ['green', 'yellow'],
  history: {
    1: { round: 1, player: 1, life: [40, 40], damage: [[0, 0], [0, 0]] },
    2: { round: 1, player: 0, life: [40, 38], damage: [[0, 0], [0, 0]] },
    3: { round: 2, player: 1, life: [50, 30], damage: [[0, 0], [8, 0]] },
  },
};

const trackedJournal = `---
winner_deck: "[[Cluestone/Opponents/Amy/Gorma.md]]"
date: 2026-12-10
deck: The Fool's Journey
result: Loss
opponents:
  - Amy
opponent_decks:
  - "[[Cluestone/Opponents/Amy/Gorma.md]]"
tracker_history: "[[Cluestone/Deck/The Fool's Journey/Games/History/be6f9855-d1ea-4884-bf48-f25c668a2209.md]]"
tracker_game_id: be6f9855-d1ea-4884-bf48-f25c668a2209
---

## How did it go?
Amy won with [[gorma-the-gullet|Gorma]].

## What did you learn?
[[eruth-tormented-prophet|Eruth]] is great.

## Any changes needed?

`;

const handJournal = `---
tags:
  - magic
date: 2026-11-07
deck: Bleeding Angels
opponents:
  - Amy
  - Cody
result: Win
---

# How did it go?
Pretty well! [[Cluestone/Deck/Bleeding Angels/Cards/buried-alive|Buried Alive]] helped.
# What did you learn?
# Any changes needed?
- [x] Swap Rhys
`;

describe('reading the plugin’s games', () => {
  it('joins a journal to its tracker history', () => {
    const { games, problems } = readPluginGames([
      { path: "Cluestone/Deck/The Fool's Journey/Games/2026-12-10.md", text: trackedJournal },
      { path: "Cluestone/Deck/The Fool's Journey/Games/History/be6f9855-d1ea-4884-bf48-f25c668a2209.md", text: history(tracked) },
    ]);
    expect(problems).toEqual([]);
    expect(games).toHaveLength(1);
    const [game] = games;
    expect(game).toMatchObject({
      id: 'be6f9855-d1ea-4884-bf48-f25c668a2209',
      playedOn: '2026-12-10',
      ending: { kind: 'win', seat: 0 },
      seats: [
        { player: 'Amy', deck: 'Gorma', self: false },
        { player: 'You', deck: "The Fool's Journey", self: true },
      ],
    });
    expect(game?.journal).toBe('How did it go?\nAmy won with Gorma.\n\nWhat did you learn?\nEruth is great.');
    expect(game?.tracker?.turn).toBe(3);
    expect(Object.keys(game!.tracker!.history)).toEqual(['1', '2', '3']);
    expect(game?.tracker?.life).toEqual([98, -2]);
  });

  it('reads a hand-written journal, where a loss has no recorded winner', () => {
    const { games } = readPluginGames([
      { path: 'Cluestone/Deck/Bleeding Angels/Games/2026-11-06.md', text: handJournal },
      { path: 'Cluestone/Deck/Moth-Eaten/Games/2026-11-06.md', text: handJournal.replace('result: Win', 'result: Loss').replace('Bleeding Angels', 'Moth-Eaten') },
      { path: 'Cluestone/Deck/Moth-Eaten/Decklist.md', text: '---\n---\n' },
    ]);
    const byDeck = games.map((game) => [game.seats[0]?.deck, game.playedOn, game.seats.map((seat) => seat.player), game.ending]);
    expect(byDeck).toHaveLength(2);
    expect(byDeck).toContainEqual(['Bleeding Angels', '2026-11-07', ['You', 'Amy', 'Cody'], { kind: 'win', seat: 0 }]);
    expect(byDeck).toContainEqual(['Moth-Eaten', '2026-11-07', ['You', 'Amy', 'Cody'], { kind: 'loss' }]);
    const angels = games.find((game) => game.seats[0]?.deck === 'Bleeding Angels');
    expect(angels?.journal).toBe('How did it go?\nPretty well! Buried Alive helped.\n\nAny changes needed?\n- [x] Swap Rhys');
    expect(angels?.id).toBe(stableId('Cluestone/Deck/Bleeding Angels/Games/2026-11-06.md'));
  });

  it('keeps a tracked game whose journal is gone, and reports notes it can’t read', () => {
    const { games, problems } = readPluginGames([
      { path: 'Cluestone/Deck/Marina/Games/History/abc.md', text: history({ ...tracked, outcome: 1 }) },
      { path: 'Cluestone/Deck/Marina/Games/History/broken.md', text: 'no json here' },
      { path: 'Cluestone/Deck/Marina/Games/2026-12-01.md', text: '---\ndate: 2026-12-01\n---\n' },
    ]);
    expect(games).toHaveLength(1);
    expect(games[0]).toMatchObject({ id: 'abc', ending: { kind: 'win', seat: 1 }, journal: undefined });
    expect(problems.map((problem) => problem.path)).toEqual(['Cluestone/Deck/Marina/Games/History/broken.md', 'Cluestone/Deck/Marina/Games/2026-12-01.md']);
  });

  it('turns links into names and makes ids that look like UUIDs', () => {
    expect(plainLinks('[[a/b/Gorma.md]] and [[x|Shown]]')).toBe('Gorma and Shown');
    expect(stableId('x')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(stableId('x')).toBe(stableId('x'));
    expect(stableId('x')).not.toBe(stableId('y'));
  });
});

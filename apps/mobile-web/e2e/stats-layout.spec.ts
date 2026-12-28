import { expect, test } from '@playwright/test';

import { fittingTags, statsLayout } from '../src/components/deck/stats-layout';

test('the Statistics panels fit at every width', () => {
  for (const short of [false, true]) {
    let games = 0;
    for (let width = 288; width <= 1500; width++) {
      const { oneRow, padding, gap, ringWidth, gamesWidth, tagsWidth, barsWidth, height, games: listed } = statsLayout(width, short);
      const inner = width - 2 * padding;
      if (oneRow) expect(ringWidth + gamesWidth + tagsWidth + barsWidth + 3 * gap).toBeLessThanOrEqual(inner);
      else {
        expect(ringWidth + gap + gamesWidth).toBeLessThanOrEqual(inner);
        expect(tagsWidth + gap + barsWidth).toBeLessThanOrEqual(inner);
      }
      expect(Math.min(gamesWidth, tagsWidth)).toBeGreaterThan(90);
      expect(height).toBeLessThanOrEqual(ringWidth);
      // More room never lists fewer games.
      expect(listed).toBeGreaterThanOrEqual(games);
      games = listed;
    }
    expect(games).toBe(short ? 2 : 4);
  }
});

test('the top tags fill the rows they have, and a chosen one always shows', () => {
  const tags = ['a', 'b', 'c', 'd', 'e'].map((label) => ({ label }));
  const labels = (chosen: string[]) => fittingTags(tags, chosen, 100, 2, () => 45).map((tag) => tag.label);
  expect(labels([])).toEqual(['a', 'b', 'c', 'd']);
  expect(labels(['e'])).toEqual(['a', 'b', 'c', 'e']);
});

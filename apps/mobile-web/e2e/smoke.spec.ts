import { expect, test } from '@playwright/test';

test('opens the tracker and changes life', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByText('Turn 1 · Round 1', { exact: false })).toBeVisible();
  const life = page.getByLabel('Seat 1 life');
  await expect(life).toHaveText('40');
  await page.getByLabel('Seat 1 lose 1 life').click();
  await expect(life).toHaveText('39');
  await page.getByText('Next turn').click();
  await expect(page.getByText('Turn 2 ·', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
});

test('each half of a seat is a tap zone', async ({ page }) => {
  await page.goto('/');
  const life = page.getByLabel('Seat 2 life');
  await expect(life).toHaveText('40');
  const plus = page.getByLabel('Seat 2 gain 1 life');
  const box = await plus.boundingBox();
  // Tap near the middle of the seat, far from the + hint at the edge.
  await page.mouse.click(box!.x + 10, box!.y + box!.height / 2);
  await expect(life).toHaveText('41');
  // Long press changes by 10.
  await page.getByLabel('Seat 2 lose 1 life').click({ delay: 900 });
  await expect(life).toHaveText('31');
});

test('opens the on-device database and creates your profile', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByText(/Database ready \(schema \d+ of \d+\)/)).toBeVisible();
  await expect(page.getByText('Your profile: You')).toBeVisible();
});

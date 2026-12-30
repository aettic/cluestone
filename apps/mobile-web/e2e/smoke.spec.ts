import { type Page, expect, test } from '@playwright/test';

// The welcome card and one-time tips float over the page; closing them is what a new player does first.
test.beforeEach(async ({ page }, info) => {
  if (info.title.startsWith('tips show once')) return; // this test closes them itself
  await page.addLocatorHandler(page.getByRole('button', { name: /^(Got it|Let's go|Skip tips)$/ }), (button) => button.click());
});

/** Drags across a seat with the mouse, the way a finger swipes it on a phone. */
async function swipeSeat(page: Page, seat: number, dx: number, dy: number) {
  const box = (await page.getByTestId(`seat-${seat}`).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let step = 1; step <= 12; step++) {
    await page.mouse.move(x + (dx * step) / 12, y + (dy * step) / 12);
    await page.waitForTimeout(20);
  }
  await page.mouse.up();
}

test('opens the tracker and changes life', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/tracker');
  await expect(page.getByTestId('toolbar-status')).toHaveText(/^Round 1, Turn 1 · Seat \d$/);
  const life = page.getByLabel('Seat 1 life');
  await expect(life).toHaveText('40');
  await page.getByLabel('Seat 1 lose 1 life').click();
  await expect(life).toHaveText('39');
  await page.getByLabel('Next turn').click();
  await expect(page.getByTestId('toolbar-status')).toHaveText(/^Round \d, Turn 2 · Seat \d$/);
  expect(errors).toEqual([]);
});

test('a new game asked for with a deck seats that deck', async ({ page }) => {
  await page.goto('/decks');
  await page.getByRole('button', { name: 'New deck' }).first().click();
  await page.getByLabel('Name').fill('Moth-Eaten');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.waitForURL(/\/decks\/[\w-]+/);
  const deck = page.url().split('/decks/')[1]!.split(/[?/]/)[0]!;

  // As the Home Screen widget's New game button does: it always asks, whatever is on the table.
  const confirm = page.getByRole('dialog', { name: 'Start a new game?' });
  await page.goto(`/tracker?new=1&deck=${deck}`);
  await confirm.getByRole('button', { name: 'New game' }).click();
  await expect(page.getByText(/· Moth-Eaten/).first()).toBeVisible();

  // A game being played is replaced, and the deck still gets its seat, once.
  await page.getByLabel('Seat 4 lose 1 life').click();
  await expect(page.getByLabel('Seat 4 life')).toHaveText('39');
  // Changes are saved shortly after they happen, and page.goto reloads the app.
  await page.waitForTimeout(1000);
  await page.goto(`/tracker?new=2&deck=${deck}`);
  await expect(confirm).toContainText('won’t be saved');
  await confirm.getByRole('button', { name: 'New game' }).click();
  await expect(page.getByLabel('Seat 4 life')).toHaveText('40');
  await expect(page.locator('[data-testid^="seat-"]').getByText(/· Moth-Eaten/)).toHaveCount(1);
});

test('tracker settings wait for the checkmark, then start a new game or apply to the next one', async ({ page }) => {
  await page.goto('/tracker');
  const openSettings = async () => {
    await page.getByTestId('turn-button').click({ delay: 900 });
    await page.getByTestId('game-menu').getByRole('button', { name: 'Settings' }).click();
  };
  const settings = page.getByRole('dialog', { name: 'Settings' });
  const ask = page.getByRole('dialog', { name: 'Apply these settings?' });

  // Resuming keeps the game on the table as it is.
  await openSettings();
  await settings.getByRole('button', { name: '5 players' }).click();
  await settings.getByRole('button', { name: 'Start at 20 life' }).click();
  await settings.getByRole('button', { name: 'Done' }).click();
  await ask.getByRole('button', { name: 'Apply and resume game' }).click();
  await expect(page.getByLabel('Seat 1 life')).toHaveText('40');
  await expect(page.getByLabel('Seat 5 life')).toHaveCount(0);

  // Nothing changed this time, so there is nothing to ask.
  await openSettings();
  await settings.getByRole('button', { name: 'Done' }).click();
  await expect(settings).toBeHidden();
  await expect(ask).toBeHidden();

  await openSettings();
  await settings.getByRole('button', { name: 'Start at 60 life' }).click();
  await settings.getByRole('button', { name: 'Done' }).click();
  await ask.getByRole('button', { name: 'Apply and start new game' }).click();
  await expect(page.getByLabel('Seat 5 life')).toHaveText('60');
});

test('each half of a seat is a tap zone', async ({ page }) => {
  await page.goto('/tracker');
  const life = page.getByLabel('Seat 2 life');
  await expect(life).toHaveText('40');
  const plus = page.getByLabel('Seat 2 gain 1 life');
  const box = await plus.boundingBox();
  // Tap near the middle of the seat, far from the + hint at the edge.
  await page.mouse.click(box!.x + 10, box!.y + box!.height / 2);
  await expect(life).toHaveText('41');
  // Holding for a second changes by 10, then by 10 more every half second.
  await page.getByLabel('Seat 2 lose 1 life').click({ delay: 1200 });
  await expect(life).toHaveText('31');
  await page.getByLabel('Seat 2 lose 1 life').click({ delay: 1750 });
  await expect(life).toHaveText('11');
});

test('holding the center button opens the game menu', async ({ page }) => {
  await page.goto('/tracker');
  const button = page.getByTestId('turn-button');
  await button.click({ delay: 900 });
  const menu = page.getByTestId('game-menu');
  await expect(menu).toBeVisible();
  // Holding did not pass the turn.
  await expect(page.getByTestId('toolbar-status')).toHaveText(/^Round 1, Turn 1 · Seat \d$/);
  for (const label of ['Random', 'Settings', 'Extra turn', 'Rewind', 'Reset', 'End game']) {
    await expect(menu.getByRole('button', { name: label, exact: true })).toBeVisible();
  }
  await menu.getByRole('button', { name: 'Extra turn' }).click();
  await expect(menu).toBeHidden();
  await expect(page.getByTestId('toolbar-status')).toHaveText(/^Round \d, Turn 2 · Seat \d$/);

  // Rewind back to turn 1.
  await button.click({ delay: 900 });
  await page.getByTestId('game-menu').getByRole('button', { name: 'Rewind' }).click();
  // Two turns: Now at 12 and turn 1 straight below. Tap turn 1, check the preview, then commit.
  const dial = await page.getByTestId('rewind-dial').boundingBox();
  await page.mouse.click(dial!.x + dial!.width / 2, dial!.y + dial!.height / 2 + dial!.height * 0.39);
  await expect(page.getByTestId('rewind-turn')).toHaveText(/Turn 1 · Round 1/);
  await page.getByRole('button', { name: 'Rewind to this turn' }).click();
  await expect(page.getByTestId('toolbar-status')).toHaveText(/^Round 1, Turn 1 · Seat \d$/);

  // End game asks to confirm.
  await button.click({ delay: 900 });
  await page.getByTestId('game-menu').getByRole('button', { name: 'End game' }).click();
  await page.getByRole('button', { name: 'Seat 3 won' }).click();
  await page.getByRole('button', { name: 'End game', exact: true }).click();
  await expect(page.getByTestId('toolbar-status')).toHaveText('Game over · Seat 3 won');

  // Then straight on to who played what, and notes; the game goes into the history.
  await expect(page.getByLabel('Result: Seat 3 won')).toBeVisible();
  await page.getByRole('button', { name: /^Seat 1: .*Choose the player and deck$/ }).click();
  await page.getByRole('button', { name: 'You', exact: true }).click();
  await page.getByRole('button', { name: 'No deck', exact: true }).click();
  // Now that you're seated, the result is yours.
  await expect(page.getByLabel('Result: Loss')).toBeVisible();
  await page.getByRole('textbox', { name: 'Notes' }).fill('Seat 3 drew every card.');
  await page.getByRole('dialog', { name: 'Game over' }).getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Game over' })).toBeHidden();
  // In-app navigation, as a person would: a reload could cut off the notes' save.
  await page.getByRole('tab', { name: 'Insights', exact: true }).click();
  await page.getByRole('button', { name: /Seat 3 won$/ }).click();
  await expect(page.getByLabel('Result: Loss')).toBeVisible();
  // The seat grid steps through the tracked turns; tapping your seat opens its notes,
  // which show as text (with any card names linked) and tapping them edits.
  await expect(page.getByText(/^End of game/)).toBeVisible();
  // Every seat's notes also sit at the bottom of the game.
  await expect(page.getByRole('button', { name: 'Edit notes' })).toHaveText('Seat 3 drew every card.');
  await page.getByRole('button', { name: /^You.*Open notes$/ }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Edit notes' })).toHaveText('Seat 3 drew every card.');
});

test('logs a game played without the tracker', async ({ page }) => {
  await page.goto('/games');
  await page.getByRole('button', { name: 'Log game' }).click();
  await page.getByRole('button', { name: 'Players: 4 players' }).click();
  await page.getByRole('menuitem', { name: '3 players' }).click();
  await page.getByRole('button', { name: 'Choose the player and deck for seat 2' }).click();
  await page.getByRole('button', { name: 'You', exact: true }).click();
  await page.getByRole('button', { name: 'No deck', exact: true }).click();
  await page.getByRole('checkbox', { name: 'You won' }).click();
  await page.getByRole('button', { name: 'Save game' }).click();
  await expect(page.getByLabel('Result: Win')).toBeVisible();
  await expect(page.getByText('Logged by hand')).toBeVisible();

  // Saved in the browser's database: still there after the page loads again.
  await page.goto('/games');
  await expect(page.getByText(/win rate over 1 decided game/)).toBeVisible();
});

test('a deck revision keeps a note, written from the Games page', async ({ page }) => {
  await page.goto('/decks');
  await page.getByRole('button', { name: 'New deck' }).first().click();
  await page.getByLabel('Name').fill('Moth-Eaten');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.waitForURL(/\/decks\/[\w-]+/);
  const deck = page.url().split('/decks/')[1]!.split(/[?/]/)[0]!;
  await page.goto(`/games?deck=${deck}`);
  await page.getByRole('button', { name: 'Add a note to v1' }).click();
  const note = page.getByRole('textbox', { name: 'Note on v1' });
  await note.fill('Fewer lands, more removal.');
  await note.blur();
  // Beside the stats, and on the revision in the timeline.
  await expect(page.getByText('Fewer lands, more removal.')).toHaveCount(2);

  // Still there on the revision's own page after loading again; emptying it removes it.
  await page.goto(`/decks/${deck}/revision?n=1`);
  await page.getByRole('button', { name: 'Edit note on v1' }).click();
  await note.fill('');
  await note.blur();
  await expect(page.getByRole('button', { name: 'Add a note to v1' })).toBeVisible();
});

test('opens the on-device database and creates your profile (shown as Your name)', async ({ page }) => {
  await page.goto('/settings/account');
  await expect(page.getByText('Your name: You')).toBeVisible();
  await page.goto('/settings/about');
  await expect(page.getByText(/Database ready \(schema \d+ of \d+\)/)).toBeVisible();
});

test('settings open on General beside the category list, and a narrow window lists the categories first', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: 'General' })).toBeVisible();
  await expect(page.getByText('Appearance', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByText('Sync commander damage with life', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/settings\/play$/);

  await page.setViewportSize({ width: 500, height: 800 });
  await page.goto('/settings');
  await expect(page.getByText('Appearance', { exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'Decks and cards' }).click();
  await expect(page.getByText('Show archived decks', { exact: true })).toBeVisible();
});

test('commander damage syncs with life and splits for partners', async ({ page }) => {
  await page.goto('/tracker');
  // Swiping a seat sideways turns it into the commander damage view; its counters are the other seats'.
  await swipeSeat(page, 1, -240, 0);
  const damage = page.getByLabel('Seat 1 commander damage from Seat 2', { exact: true });
  await expect(damage).toHaveText('0');
  const add = page.getByLabel('Seat 1 damage from Seat 2: gain 1 damage');
  await add.click();
  await add.click();
  await expect(damage).toHaveText('2');
  // Holding changes it by 10, like life.
  await add.click({ delay: 1200 });
  await expect(damage).toHaveText('12');
  await page.getByLabel('Seat 1 damage from Seat 2: lose 1 damage').click();
  await expect(damage).toHaveText('11');
  await page.getByTestId('seat-1').getByRole('button', { name: 'Done' }).click();
  await expect(page.getByLabel('Seat 1 life')).toHaveText('29');
});

test('imports games from an Obsidian vault folder', async ({ page }) => {
  await page.goto('/settings/account');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose vault folder' }).click();
  // Relative to this app's folder, where Playwright runs.
  await (await chooser).setFiles('e2e/fixtures/vault');
  await expect(page.getByText('Found 2 games in 2 notes (1 with a replay).')).toBeVisible();
  await page.getByRole('button', { name: 'Import 2 games' }).click();
  await expect(page.getByText('Imported 2 games.')).toBeVisible();
  await expect(page.getByText('Added friends: Mike, Cody, Amy.')).toBeVisible();
  await page.goto('/games');
  await expect(page.getByText('Lost · winner not recorded')).toBeVisible();
  await expect(page.getByText('You won')).toBeVisible();
});

test('a seat’s name picks its player, and the ended game is saved with them', async ({ page }) => {
  await page.goto('/tracker');
  // Swiping a seat up or down opens its player drawer.
  await swipeSeat(page, 2, 0, 200);
  await page.getByRole('button', { name: 'You', exact: true }).click();
  await page.getByRole('button', { name: 'No deck', exact: true }).click();
  await expect(page.getByTestId('seat-2').getByText('You', { exact: true })).toBeVisible();
  await page.goto('/games');
  await expect(page.getByText('No games yet.')).toBeVisible();
});

test('the home page offers first steps until there is something to show', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'CLUESTONE' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Get started' })).toBeVisible();
  for (const label of ['Create a deck', 'Track a game', 'Log a past game']) {
    await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Track a game', exact: true }).click();
  await expect(page.getByTestId('toolbar-status')).toHaveText(/^Round 1, Turn 1 · Seat \d$/);
  await page.getByRole('tab', { name: 'Home', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'CLUESTONE' })).toBeVisible();
});

test('the maybeboard groups cards by the player’s own categories', async ({ page }) => {
  await fakeScryfall(page);
  await page.goto('/decks');
  await page.getByRole('button', { name: 'New deck' }).click();
  await page.getByLabel('Name').fill('Storm Test');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByLabel('Deck list').fill('Deck\n1 Brainstorm\n\nMaybeboard\n1 Dark Ritual\n1 Lotus Petal');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText('Imported 3 cards.')).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();

  // New maybeboard cards start uncategorized.
  await expect(page.getByRole('button', { name: 'Maybeboard, 2 cards' })).toBeVisible();
  // (The sidebar's Uncategorized status filter is a button; the category heading is plain text.)
  await expect(page.getByText('Uncategorized', { exact: true }).first()).toBeVisible();
  for (const name of ['Rituals', 'Win conditions']) {
    await page.getByLabel('Category name').fill(name);
    await page.getByRole('button', { name: 'Add category' }).click();
    await expect(page.getByText(name, { exact: true })).toBeVisible();
  }
  await expect(page.getByText('No cards in this category.')).toHaveCount(2);

  await page.getByRole('button', { name: 'Move Dark Ritual to a category' }).click();
  await page.getByRole('button', { name: 'Rituals', exact: true }).click();
  await expect(page.getByText('No cards in this category.')).toHaveCount(1);

  // Deleting the category puts its cards back in Uncategorized.
  await page.getByRole('button', { name: 'Edit category Rituals' }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Rituals')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Move Dark Ritual to a category' })).toBeVisible();
  // A button can't hold another on the web: card buttons and their move handles are siblings.
  await expect(page.locator('button button')).toHaveCount(0);
});

test('a game opens beside the timeline where there is room, and on its own page where there is not', async ({ page }) => {
  await page.goto('/settings/account');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose vault folder' }).click();
  await (await chooser).setFiles('e2e/fixtures/vault');
  await page.getByRole('button', { name: 'Import 2 games' }).click();
  await expect(page.getByText('Imported 2 games.')).toBeVisible();
  await page.setViewportSize({ width: 868, height: 760 });
  await page.goto('/games');
  const tiles = page.getByRole('button', { name: /2026.*\. / });
  const timeline = page.getByRole('heading', { name: 'Insights', exact: true });
  await expect(tiles).toHaveCount(2);
  await expect(page.getByText('By table size')).toBeVisible();
  await tiles.first().click();
  await expect(page.getByRole('button', { name: 'Back to stats' })).toBeVisible();
  await expect(page.getByLabel(/^Result: /)).toBeVisible();
  await expect(page.getByText('By table size')).toBeHidden();
  await expect(timeline).toBeVisible();

  // Too narrow for both: the open game gets the page. Wide again: back beside the timeline.
  await page.setViewportSize({ width: 420, height: 800 });
  await expect(page).toHaveURL(/\/games\/[\w-]+\?/);
  await expect(page.getByRole('button', { name: 'Back to Games' })).toBeVisible();
  await page.setViewportSize({ width: 868, height: 760 });
  await expect(page.getByRole('button', { name: 'Back to stats' })).toBeVisible();
  await expect(timeline).toBeVisible();

  // Deleting it brings the stats back, and the timeline follows.
  await page.getByRole('button', { name: 'Delete game' }).click();
  await page.getByRole('button', { name: 'Delete game' }).last().click();
  await expect(page.getByText('By table size')).toBeVisible();
  await expect(tiles).toHaveCount(1);
  await tiles.first().click();
  await page.getByRole('button', { name: 'Back to stats' }).click();
  await expect(page.getByText('By table size')).toBeVisible();

  // On a phone a game is its own page, with the timeline behind Back.
  await page.setViewportSize({ width: 420, height: 800 });
  await tiles.first().click();
  await page.getByRole('button', { name: 'Back to Games' }).click();
  await expect(timeline).toBeVisible();
});

test('comparing two revisions shows the cards that changed first', async ({ page }) => {
  test.slow();
  await fakeScryfall(page);
  const importList = async (list: string, replace?: boolean) => {
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await page.getByLabel('Deck list').fill(list);
    if (replace) await page.getByLabel('Replace the current list').click();
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await page.getByRole('button', { name: 'Done' }).click();
  };
  await page.goto('/decks');
  await page.getByRole('button', { name: 'New deck' }).first().click();
  await page.getByLabel('Name').fill('Moth-Eaten');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.waitForURL(/\/decks\/[\w-]+/);
  const deckUrl = page.url();
  const deck = deckUrl.split('/decks/')[1]!.split(/[?/]/)[0]!;
  await importList('1 Brainstorm\n1 Dark Ritual\n10 Island');
  // Two games played with it, so the next change starts a revision.
  await page.goto('/settings/account');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose vault folder' }).click();
  await (await chooser).setFiles('e2e/fixtures/vault');
  await page.getByRole('button', { name: 'Import 2 games' }).click();
  await expect(page.getByText('Imported 2 games.')).toBeVisible();
  await page.goto(deckUrl);
  await importList('1 Brainstorm\n1 Lotus Petal\n9 Island\n3 Swamp', true);

  await page.goto(`/games?deck=${deck}`);
  // Four came in (a Lotus Petal and three Swamps) for the two that went out.
  await expect(page.getByText('2 cards swapped, 2 added')).toBeVisible();
  await page.getByRole('button', { name: 'Compare to previous' }).click();
  await expect(page.getByRole('button', { name: 'See cards' })).toBeHidden();
  // A guess at each swap: a land for a land, and what is left for the spell. The other two Swamps replaced nothing.
  const swap = (out: string) => page.getByRole('button', { name: `Change what replaced ${out}` }).locator('..');
  await expect(swap('Island').getByRole('button', { name: 'Count changed: Island, 10 → 9' })).toBeVisible();
  await expect(swap('Island').getByRole('button', { name: 'Added Swamp', exact: true })).toBeVisible();
  await expect(swap('Dark Ritual').getByRole('button', { name: 'Removed Dark Ritual', exact: true })).toBeVisible();
  await expect(swap('Dark Ritual').getByRole('button', { name: 'Added Lotus Petal', exact: true })).toBeVisible();
  // How many copies is only said when it's more than one.
  await expect(page.getByRole('button', { name: 'Added Swamp, x2' })).toBeVisible();
  // The player knows better, and it's remembered.
  await page.getByRole('button', { name: 'Change what replaced Dark Ritual' }).click();
  await page.getByRole('menuitem', { name: 'Swamp' }).click();
  await expect(swap('Dark Ritual').getByRole('button', { name: 'Added Swamp', exact: true })).toBeVisible();
  await page.reload();
  await expect(swap('Dark Ritual').getByRole('button', { name: 'Added Swamp', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose what Lotus Petal replaced' })).toBeVisible();
  // The same swap, seen from the newer revision back to the older one.
  await page.goto(`/decks/${deck}/revision?n=2&compare=1`);
  await expect(page.getByRole('button', { name: 'Change what replaced Swamp' }).locator('..').getByRole('button', { name: 'Added Dark Ritual', exact: true })).toBeVisible();
  await page.goBack();
  await page.getByRole('button', { name: 'Change what replaced Dark Ritual' }).click();
  await page.getByRole('menuitem', { name: 'Use the guess' }).click();
  await expect(swap('Dark Ritual').getByRole('button', { name: 'Added Lotus Petal', exact: true })).toBeVisible();
  const [cards, record] = await Promise.all(['Cards changed', 'Record'].map((title) => page.getByText(title, { exact: true }).boundingBox()));
  expect(cards!.y).toBeLessThan(record!.y);
  await page.getByRole('button', { name: 'Added Lotus Petal', exact: true }).click();
  await expect(page.getByText('Added in v2')).toBeVisible();

  // The commander is marked, both when another card replaces it and when a card already in the deck does.
  await page.goto(deckUrl);
  await importList('Commander\n1 Brainstorm\n\nDeck\n1 Lotus Petal\n9 Island\n3 Swamp', true);
  await page.goto(`/decks/${deck}/revision?n=1&compare=2`);
  await expect(page.getByRole('button', { name: 'Commander changed: Brainstorm, now commander' })).toBeVisible();
  await page.goto(deckUrl);
  await importList('Commander\n1 Opt\n\nDeck\n1 Lotus Petal\n9 Island\n3 Swamp', true);
  await page.goto(`/decks/${deck}/revision?n=1&compare=2`);
  await expect(page.getByRole('button', { name: 'Added Opt, commander' })).toBeVisible();

  // An old revision can be exported like the deck, and brought back as a new one.
  await page.getByRole('button', { name: 'Stop comparing' }).click();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByText('Export as text')).toBeVisible();
  await expect(page.getByLabel('Exported deck list')).toHaveValue(/1x Dark Ritual/);
  await page.getByRole('button', { name: 'Close', exact: true }).last().click();
  await page.getByRole('button', { name: 'Revert to v1' }).click();
  await page.getByRole('button', { name: 'Revert', exact: true }).click();
  await page.waitForURL(new RegExp(`/decks/${deck}$`));
  await expect(page.getByText('Dark Ritual').first()).toBeVisible();
  await page.goto(`/decks/${deck}/revision?n=3&compare=1`);
  await expect(page.getByText('Both revisions have the same cards.')).toBeVisible();
  // On the current revision, Revert undoes it.
  await page.goto(`/decks/${deck}/revision?n=3`);
  await expect(page.getByRole('button', { name: 'Revert to v2' })).toBeVisible();

  // With a note it stays, even when its changes are undone. Without one, the player can remove it.
  const note = page.getByRole('textbox', { name: 'Note on v3' });
  await page.getByRole('button', { name: 'Add a note to v3' }).click();
  await note.fill('Trying the old list.');
  await note.blur();
  await expect(page.getByText('Trying the old list.')).toBeVisible();
  await page.goto(deckUrl);
  await importList('Commander\n1 Opt\n\nDeck\n1 Lotus Petal\n9 Island\n3 Swamp', true);
  await page.goto(`/decks/${deck}/revision?n=3`);
  await page.getByRole('button', { name: 'Edit note on v3' }).click();
  await note.fill('');
  await note.blur();
  await expect(page.getByRole('button', { name: 'Add a note to v3' })).toBeVisible();
  await page.goto('/games');
  await expect(page.getByText(/Moth-Eaten revised to v3 · no card changes/)).toBeVisible();
  await page.goto(`/games?deck=${deck}`);
  await expect(page.getByText('no card changes')).toBeVisible();
  await page.getByRole('button', { name: 'Delete v3' }).first().click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('Current list (v2)')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Revision 3' })).toBeHidden();
  // Trying a list and going back, from the Games page: the history keeps both.
  await page.getByRole('button', { name: 'v1', exact: true }).click();
  // Games were played with v1, so it can't be deleted.
  await expect(page.getByRole('button', { name: 'Revert to v1' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete v1' })).toBeHidden();
  await page.getByRole('button', { name: 'Revert to v1' }).click();
  await page.getByRole('button', { name: 'Revert', exact: true }).click();
  await expect(page.getByText('Current list (v3)')).toBeVisible();
  await expect(page.getByText(/^back to v1 · new commander/)).toBeVisible();
  await page.getByRole('button', { name: 'Delete v3' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('Current list (v2)')).toBeVisible();
  // Undoing the changes otherwise drops the version by itself.
  await page.goto(deckUrl);
  await importList('1 Brainstorm\n1 Dark Ritual\n10 Island', true);
  await page.goto(`/games?deck=${deck}`);
  await expect(page.getByText('Current list (v1)')).toBeVisible();
});

/** Scryfall is stood in for, so tests with cards run offline: a basic land is a land, and any other name an instant. */
async function fakeScryfall(page: Page): Promise<void> {
  await page.route('https://api.scryfall.com/cards/collection', async (route) => {
    const { identifiers } = route.request().postDataJSON() as { identifiers: { name: string }[] };
    const data = identifiers.map(({ name }) => {
      const id = name.toLowerCase().replace(/\W+/g, '-');
      const land = ['Island', 'Swamp'].includes(name);
      return { id, oracle_id: `oracle-${id}`, name, type_line: land ? `Basic Land — ${name}` : 'Instant', cmc: land ? 0 : 1, set: 'tst', collector_number: '1', lang: 'en', finishes: ['nonfoil'], rarity: 'common' };
    });
    await route.fulfill({ json: { data, not_found: [] } });
  });
}

/** A signed-in session as Supabase returns it, with a token that looks like a real one. */
function fakeUser(email: string) {
  return {
    id: '11111111-2222-4333-8444-555555555555',
    aud: 'authenticated',
    role: 'authenticated',
    email,
    app_metadata: {},
    user_metadata: {},
    identities: [
      {
        identity_id: '66666666-2222-4333-8444-555555555555',
        id: '11111111-2222-4333-8444-555555555555',
        user_id: '11111111-2222-4333-8444-555555555555',
        provider: 'email',
        identity_data: { email },
      },
    ],
  };
}

function fakeSession(email: string) {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  const user = fakeUser(email);
  return {
    access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: user.id, email, role: 'authenticated', exp: expiresAt })}.signature`,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expiresAt,
    refresh_token: 'fake-refresh-token',
    user,
  };
}

/** The sync server's sign-in is replaced by a fake that accepts the code 123456. */
async function fakeSignIn(page: Page): Promise<string[]> {
  const requests: string[] = [];
  await page.route('https://*.supabase.co/auth/v1/**', async (route) => {
    const request = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const path = new URL(request.url()).pathname;
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    requests.push(`${request.method()} ${path}`);
    if (path.endsWith('/otp')) return route.fulfill({ status: 200, headers: cors, json: {} });
    if (path.endsWith('/verify')) {
      const { email, token } = request.postDataJSON() as { email: string; token: string };
      if (token !== '123456') {
        return route.fulfill({ status: 403, headers: cors, json: { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' } });
      }
      return route.fulfill({ status: 200, headers: cors, json: fakeSession(email) });
    }
    if (path.endsWith('/logout')) return route.fulfill({ status: 204, headers: cors });
    // The server offers Google (but not Apple) sign-in.
    if (path.endsWith('/settings')) return route.fulfill({ status: 200, headers: cors, json: { external: { email: true, google: true, apple: false } } });
    if (path.endsWith('/user') && request.method() === 'GET') return route.fulfill({ status: 200, headers: cors, json: fakeUser('taylor@example.com') });
    return route.fulfill({ status: 404, headers: cors, json: {} });
  });
  return requests;
}

test('signs in with an email code and signs out', async ({ page }) => {
  const requests = await fakeSignIn(page);

  // The account has no data yet, so signing in uploads this device's (accepted and ignored here);
  // the PowerSync service is out of reach, so the sync status stays at "Connecting".
  await page.route('https://*.supabase.co/rest/v1/**', async (route) => {
    const request = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (request.method() === 'GET') return route.fulfill({ status: 406, headers: cors, json: { code: 'PGRST116', message: 'no rows', details: '', hint: null } });
    return route.fulfill({ status: 201, headers: cors, json: [] });
  });
  await page.route('https://*.powersync.journeyapps.com/**', (route) => route.abort());

  await page.goto('/settings/account');
  await page.getByLabel('Email').fill('not an email');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByText('Type your email address')).toBeVisible();

  await page.getByLabel('Email').fill('taylor@example.com');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByText('We sent a code to taylor@example.com')).toBeVisible();

  await page.getByLabel('Code from the email').fill('000000');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('That code is wrong or has expired')).toBeVisible();

  // Pasting the code with a space in it still works.
  await page.getByLabel('Code from the email').fill('123 456');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Signed in as taylor@example.com')).toBeVisible();

  // The session is kept in the browser, so it survives a reload.
  await page.reload();
  await expect(page.getByText('Signed in as taylor@example.com')).toBeVisible();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('Choose what to do with the copy on this device')).toBeVisible();
  await page.getByRole('button', { name: 'Keep a copy here' }).click();
  await expect(page.getByLabel('Email')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Email')).toBeVisible();
  expect(requests).toContain('POST /auth/v1/logout');
});

test('Google sign-in on the web goes to the sync server, and an account can be deleted', async ({ page }) => {
  const requests = await fakeSignIn(page);
  await page.route('https://*.supabase.co/rest/v1/**', async (route) => {
    const request = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (request.method() === 'GET') return route.fulfill({ status: 406, headers: cors, json: { code: 'PGRST116', message: 'no rows', details: '', hint: null } });
    return route.fulfill({ status: 201, headers: cors, json: [] });
  });
  await page.route('https://*.powersync.journeyapps.com/**', (route) => route.abort());
  let deleteBody: unknown;
  await page.route('https://*.supabase.co/functions/v1/delete-account', async (route) => {
    const request = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    deleteBody = request.postDataJSON();
    return route.fulfill({ status: 200, headers: cors, json: { deleted: true, apple: 'not-needed' } });
  });

  // Only the methods the server has turned on are offered.
  await page.goto('/settings/account');
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in with Apple' })).toHaveCount(0);

  // The web goes to the server's Google sign-in and comes back to Settings.
  await page.route('https://*.supabase.co/auth/v1/authorize**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'Google' }));
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  await page.waitForURL(/\/auth\/v1\/authorize/);
  const authorize = new URL(page.url());
  expect(authorize.searchParams.get('provider')).toBe('google');
  expect(authorize.searchParams.get('redirect_to')).toMatch(/\/settings$/);

  // Coming back with a problem shows it in words, and tidies the address.
  await page.goto('/settings?error=server_error&error_code=identity_already_exists&error_description=Identity+is+already+linked+to+another+user');
  await expect(page.getByText('That Google account is already used by another Cluestone account')).toBeVisible();
  await expect(page).toHaveURL(/\/settings\/account$/);

  // Signed in with an email code, Google can be added and the account deleted.
  await page.getByLabel('Email').fill('taylor@example.com');
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByLabel('Code from the email').fill('123456');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Sign-in methods')).toBeVisible();
  await expect(page.getByText('Email code')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add Google' })).toBeVisible();

  await page.getByRole('button', { name: 'Delete account' }).click();
  await expect(page.getByText('Delete your Cluestone account?')).toBeVisible();
  await page.getByRole('button', { name: 'Delete, keep a copy here' }).click();
  await expect(page.getByText('Your account was deleted.')).toBeVisible();
  await expect(page.getByLabel('Email')).toBeVisible();
  expect(deleteBody).toEqual({});
  expect(requests).toContain('GET /auth/v1/user');
});

test('first sign-in on a device whose account has the same deck asks what to do', async ({ page }) => {
  await fakeSignIn(page);
  // The account already has a deck called Atraxa (and a profile of its own), so signing in must merge.
  const at = '2026-12-14T00:00:00.000Z';
  await page.route('https://*.supabase.co/rest/v1/**', async (route) => {
    const request = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const table = new URL(request.url()).pathname.split('/').pop();
    if (request.method() === 'HEAD') return route.fulfill({ status: 200, headers: { ...cors, 'content-range': '0-0/3' } });
    if (request.method() !== 'GET') return route.fulfill({ status: 201, headers: cors, json: [] });
    if ((request.headers().accept ?? '').includes('vnd.pgrst.object')) return route.fulfill({ status: 200, headers: cors, json: { id: 'account-profile' } });
    const rows: Record<string, unknown[]> = {
      profile: [{ id: 'account-profile', kind: 'account', display_name: 'Taylor' }],
      deck: [{ id: 'account-deck', name: 'Atraxa', profile_id: 'account-profile', status: 'wip', theorycrafted: false, tags: '[]', created_at: at, updated_at: at }],
      deck_revision: [{ id: 'account-revision', deck_id: 'account-deck', number: 1, created_at: at }],
    };
    return route.fulfill({ status: 200, headers: { ...cors, 'content-range': '0-0/3' }, json: rows[table ?? ''] ?? [] });
  });
  await page.route('https://*.powersync.journeyapps.com/**', (route) => route.abort());

  await page.goto('/decks');
  await page.getByRole('button', { name: 'New deck' }).click();
  await page.getByLabel('Name').fill('atraxa');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByText('atraxa').first()).toBeVisible();

  await page.goto('/settings/account');
  await page.getByLabel('Email').fill('taylor@example.com');
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByLabel('Code from the email').fill('123456');
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page.getByText('Your account already has these decks')).toBeVisible();
  await expect(page.getByText('atraxa', { exact: true })).toBeVisible();
  await expect(page.getByText('Account: 3 cards.')).toBeVisible();
  await page.getByRole('button', { name: 'Keep both atraxa' }).click();

  // Cancelling signs out and changes nothing on this device.
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Email')).toBeVisible();
  await page.goto('/decks');
  await expect(page.getByText('atraxa')).toBeVisible();
});

test('a card named in a game note opens in its deck', async ({ page }) => {
  await fakeScryfall(page);
  const importList = async (list: string, replace?: boolean) => {
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await page.getByLabel('Deck list').fill(list);
    if (replace) await page.getByLabel('Replace the current list').click();
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await page.getByRole('button', { name: 'Done' }).click();
  };
  await page.goto('/decks');
  await page.getByRole('button', { name: 'New deck' }).first().click();
  await page.getByLabel('Name').fill('Moth-Eaten');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.waitForURL(/\/decks\/[\w-]+/);
  const deckUrl = page.url().split('?')[0]!;
  await importList('1 Brainstorm\n1 Dark Ritual\n10 Island');
  await page.goto('/settings/account');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose vault folder' }).click();
  await (await chooser).setFiles('e2e/fixtures/vault');
  await page.getByRole('button', { name: 'Import 2 games' }).click();
  await expect(page.getByText('Imported 2 games.')).toBeVisible();
  // Dark Ritual leaves the deck after the games.
  await page.goto(deckUrl);
  await importList('1 Brainstorm\n1 Lotus Petal\n10 Island', true);

  await page.goto('/games');
  await page.getByRole('button', { name: /2026.*\. / }).first().click();
  const note = page.getByRole('textbox', { name: /^Notes for .*Moth-Eaten/ });
  await note.fill('Brainstorm was great, Dark Ritual was not.');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

  // Still in the deck: its card view, on the deck's page.
  await page.getByRole('link', { name: 'Brainstorm' }).click();
  await page.waitForURL(/\/decks\/[\w-]+\?card=/);
  await expect(page.getByRole('dialog', { name: 'Brainstorm' }).getByRole('button', { name: 'Edit card' })).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).last().click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Insights' }).click();

  // No longer in it: the same card in the version that was played.
  await page.getByRole('link', { name: 'Dark Ritual' }).click();
  await page.waitForURL(/\/revision\?n=1&card=/);
  await expect(page.getByRole('dialog', { name: 'Dark Ritual' })).toBeVisible();
});

test('tips show once, stay closed, and come back from Settings', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome to Cluestone' })).toBeVisible();
  await page.getByRole('button', { name: "Let's go" }).click();
  await expect(page.getByRole('heading', { name: 'Welcome to Cluestone' })).toBeHidden();
  await page.waitForTimeout(1000); // the page is reloaded below, so let the saved setting land first
  await page.goto('/settings/general');
  await page.getByRole('button', { name: 'Show tips again' }).click();
  await expect(page.getByRole('button', { name: 'Show tips again' })).toBeDisabled();
  await page.waitForTimeout(1000);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome to Cluestone' })).toBeVisible();
});

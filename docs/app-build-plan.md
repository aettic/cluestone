# App Build Plan

**Status:** Proposed. Framework (React Native with Expo, ADR-001) confirmed 2026-12-12. Sync through Supabase with PowerSync, and accounts only for sync, confirmed 2026-12-13. Scope follows the product decisions made on 2026-12-13 from the [plugin lessons](obsidian-plugin/lessons.md), which are written into the definitions, user stories, wireframes and `database/` documents.
**Targets:** iPhone and iPad (App Store), and a web app. Android someday.

## First release (MVP) scope

**In:**

* Tracker with life and commander damage only (sync with life on by default), Previous Turn and Rewind, extra turns, automatic grey-out at 0 life or 21 commander damage, random starting player plus "make this the active player", fixed color palette, dice.
* Deck library with exact printings, statuses and roles (built-in and custom), maybeboard and tokens, legality warnings, deck stats, and **deck revisions**.
* Opponent decks as lightweight shortcuts (friend's name, deck name, commander, art).
* Shared game records with seats, journals, history and replay, and win rates with sample sizes.
* Import from the Obsidian plugin.
* Optional sign-in and sync.

**Out (later):** playtest mode, poison and other counters, custom seat colors, structured per-card observations, the Analysis timeline, Android.

## Foundations

| Area | Recommendation | Why |
| --- | --- | --- |
| App framework | React Native with Expo and TypeScript, Expo Router for navigation. **Confirmed**, keeping [ADR-001](decisions/adr_2026-08-17_stack.md). | One codebase for iOS, iPadOS and web. The plugin's TypeScript domain code ports directly. |
| Local storage | SQLite on device (PowerSync's SQLite since step 6b; expo-sqlite before), with a typed schema and migrations. | Local first: everything works offline, as in the plugin. |
| Sync and backend | Supabase (Postgres, auth, storage) with PowerSync syncing to on-device SQLite. Sync is optional. **Confirmed.** | Offline-first sync without writing a sync engine. The web app reads the same data. |
| Accounts | No account needed for local use. Sign in with Apple, Google or an email code only to turn on sync. Other players at the table are guest profiles. **Confirmed.** See the [accounts and sync plan](accounts-and-sync-plan.md). | Matches "Local First" and keeps the first-run experience fast. Apple requires Sign in with Apple if other social sign-ins are offered. |
| Card data | Scryfall, through a small server-side cache or proxy once there are many users; card cache stored locally on each device. | Respects Scryfall's rate limits and keeps decks working offline. |
| Distribution | EAS Build and Submit to TestFlight and the App Store; web hosted on a static host (for example Vercel, Netlify or Cloudflare Pages). | Standard Expo path. |
| Quality | TypeScript strict, ESLint, unit tests for the domain package (stats, tracker, import), Playwright smoke tests on web, CI on GitHub Actions. | The plugin's review checks caught real bugs. |

## Code layout

```
apps/
  mobile-web/        Expo app (iOS, iPadOS, web)
packages/
  domain/            pure TypeScript: tracker rules, stats, legality, import/export
  db/                schema, migrations, queries
  scryfall/          card search, printing lookup, rate limiting, cache (Milestone 3)
supabase/            database schema, policies, functions (Milestone 6)
```

npm workspaces tie these together. How to run and check the code is in [getting-started.md](getting-started.md).

The `domain` package is where the plugin's `life-game.ts`, `deck-stats.ts`, `commander-legality.ts`, `card-roles.ts`, `deck-import.ts` and `deck-export.ts` logic lands first, with tests that pin down the rules in [stats.md](stats.md).

## Milestones

Each milestone ends with something usable on a real device through TestFlight and on the web.

1. **Foundations.** Repository layout, CI, Expo app shell with navigation and theming, SQLite schema with migrations, `domain` package with the plugin's tracker and stats logic ported and tested. **Built** (Expo SDK 58, web target running; `deck-import.ts` and `deck-export.ts` move over with Milestone 3).
2. **Tracker.** 2 to 6 seats, life and commander damage per commander card (synced to life by default, can be turned off; a Partner toggle on the seat splits damage between two commanders), turn and round, extra turns, Previous Turn and Rewind (review an earlier turn before restoring it), dice, random starting player, and "make this the active player" without changing the turn count. A seat greys out, is skipped in turn order and counts as out when its life reaches 0 or less or it takes 21 commander damage from one source; it un-greys if those values recover. When one or no seats remain, the tracker offers to end the game with that winner (players confirm, for effects that keep someone in). End game from the menu can also finish with a winner, draw or abandon. Pause and resume. Laid out for iPhone and iPad, landscape and portrait. This is the feature most likely to be used every week, so it ships first.
3. **Decks.** Your profile, opponent decks (lightweight: friend's name, deck, commander, art), deck library with status and tags, Scryfall search and printings, import and export, commanders, maybeboard and tokens, card statuses and roles, legality warnings, deck stats. Deck revisions are created automatically when a deck changes between games.
4. **Games and history.** One shared game record per game, owned by every account linked to a seat in it; games linked to deck revisions and seats, end-of-game journal, game history, replay, deck records and win rates with sample sizes. **Built:** players and decks per seat from the tracker's Players menu and Game over dialog, Games tab with Log game and a game page (result, date, players, notes, replay), deck records by revision, Recent games in the gallery, and an early import of the plugin's game notes (web, from Settings).
5. **Plugin import.** Import a Cluestone Obsidian vault folder (decks, card notes, opponent decks, game journals and tracker history), with a report of anything it could not read.
6. **Sync and accounts.** Sign in with Apple, Google or an email code, sync across devices, merging a device's data on first sign-in, friend invites that link an opponent deck to a real deck on a friend's account (which gives them the shared game records), data export, account deletion. Planned in detail, in six steps, in [accounts-and-sync-plan.md](accounts-and-sync-plan.md).
7. **App Store release.** (Audit, checklist and step-by-step guide: [app-store-release.md](app-store-release.md).) Privacy policy and labels, App Store listing and screenshots, accessibility review, beta with a play group.
8. **Analysis (after MVP).** Timeline of revisions, games, milestones and notes; filters; per-card observations.
9. **Later:** playtest mode, more tracked values (poison, experience, energy and beyond), custom seat colors, dated per-card notes, Android.

## Things to check before release

* Scryfall: checked by Taylor. Their API may be used by free apps that add a service rather than copy Scryfall.
* Wizards of the Coast's [Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy): the app must stay free (no paywall or paid tier; ads and donations are allowed), show the policy's unofficial-content disclaimer, and avoid Wizards' logos and trademarks in its name and icon. The policy does not mention apps; see [legal notes](legal.md).
* Apple's App Review rules for account sign-in, account deletion and privacy labels.
* Licenses for the mana symbols, set symbols and fonts used in the plugin.

## Open choices

* How color filtering should treat generic-only costs such as `{3}` (kept as in the plugin for now).

## Future enhancements

* Sharing a live game across several devices at the same table. Out of scope for the MVP; each game runs on one device.

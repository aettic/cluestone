# App Build Plan (Draft)

**Status:** Draft. The app framework (React Native with Expo, ADR-001) was confirmed on 2026-12-12. The sync and account choices below are still recommendations awaiting confirmation, and the scope depends on the [open questions](obsidian-plugin/open-questions.md).
**Targets:** iPhone and iPad (App Store), and a web app. Android later.

## Recommended foundations

| Area | Recommendation | Why |
| --- | --- | --- |
| App framework | React Native with Expo and TypeScript, Expo Router for navigation. **Confirmed**, keeping [ADR-001](decisions/adr_2026-08-17_stack.md). | One codebase for iOS, iPadOS and web. The plugin's TypeScript domain code ports directly. |
| Local storage | SQLite on device (expo-sqlite), with a typed schema and migrations. | Local first: everything works offline, as in the plugin. |
| Sync and backend | Supabase (Postgres, auth, storage) with PowerSync syncing to on-device SQLite. Sync is optional. | Offline-first sync without writing a sync engine. The web app reads the same data. |
| Accounts | No account needed for local use. Sign in with Apple or email only to turn on sync. Other players at the table are guest profiles. | Matches "Local First" and keeps the first-run experience fast. Apple requires Sign in with Apple if other social sign-ins are offered. |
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
  scryfall/          card search, printing lookup, rate limiting, cache
supabase/            database schema, policies, functions
```

The `domain` package is where the plugin's `life-game.ts`, `deck-stats.ts`, `commander-legality.ts`, `card-roles.ts`, `deck-import.ts` and `deck-export.ts` logic lands first, with tests that pin down the rules in [stats.md](stats.md).

## Milestones

Each milestone ends with something usable on a real device through TestFlight and on the web.

1. **Foundations.** Repository layout, CI, Expo app shell with navigation and theming, SQLite schema with migrations, `domain` package with the plugin's tracker and stats logic ported and tested.
2. **Tracker.** 2 to 6 seats, life, commander damage with sync, turn and round, extra turns, eliminations, alternate win, draw and abandon, Previous Turn and Rewind, dice and random player, pause and resume. Laid out for iPhone and iPad, landscape and portrait. This is the feature most likely to be used every week, so it ships first.
3. **Decks.** Profiles and guest profiles, deck library with status and tags, Scryfall search and printings, import and export, commanders, maybeboard and tokens, card statuses and roles, legality warnings, deck stats. Deck revisions are created automatically when a deck changes between games.
4. **Games and history.** Games linked to deck revisions and seats, end-of-game journal, game history, replay, deck records and win rates with sample sizes.
5. **Plugin import.** Import a Cluestone Obsidian vault folder (decks, card notes, opponent decks, game journals and tracker history), with a report of anything it could not read.
6. **Sync and accounts.** Sign in, sync across devices, backups and data export, account deletion.
7. **Analysis.** Timeline of revisions, games, milestones and notes; filters; per-card observations.
8. **App Store release.** Privacy policy and labels, App Store listing and screenshots, accessibility review, beta with a play group.
9. **Later:** playtest mode, Android, sharing a game across devices at the table.

## Things to check before release

* Scryfall's current API and image terms for a public app, and Wizards of the Coast's Fan Content Policy for card images and names.
* Apple's App Review rules for account sign-in, account deletion and privacy labels.
* Licenses for the mana symbols, set symbols and fonts used in the plugin.
* An Apple Developer Program membership for TestFlight and the App Store.

## Open choices

* Exact backend (Supabase with PowerSync is the recommendation; Apple CloudKit would not cover the web app).
* Whether a game can be shared live across several devices at the same table, or is always run from one device.
* How much of playtest mode to bring over, and when.

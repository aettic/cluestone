# Accounts and Sync Plan

**Status:** Planned, 2026-12-14; Taylor's answers to the open questions are written in (see [Decisions](#decisions)). Step 6a (the server) is built: `supabase/migrations/`, `supabase/tests/database/` and `powersync/sync-config.yaml`; the hosted projects are set up by hand following [getting-started.md](getting-started.md#set-up-the-sync-server). Step 6b (the device database on PowerSync, sync off) is built too, and so is 6c: sign in with an email code, Apple or Google, add another sign-in method and delete account (Apple and Google need the console setup in [getting-started.md](getting-started.md#8-set-up-apple-and-google-sign-in) and a new development build before they can be tried on a device). Step 6d is built: your own data syncs between devices, including the first-sign-in merge when the account and the device both have data. Step 6e is built too: friends can be invited and connected, a game someone else logs waits for the player's approval, and friend's-deck shortcuts can be matched to real decks. Step 6f isn't built yet. This expands Milestone 6 of the [app build plan](app-build-plan.md).
**Decided so far:** sign-in is optional and only needed for sync; sign in with **Apple**, **Google** or an **email code** (no passwords); native sign-in sheets on iPhone and iPad; app identifier `com.aettic.cluestone`; web domain `cluestoneapp.com`; Supabase for accounts and the server database; PowerSync to keep each device's SQLite database in step with the server; the app stays free.

## The short version

* Cluestone keeps working exactly as it does now with no account. Everything lives on the device.
* In Settings, a **Sync** section offers three buttons: *Sign in with Apple*, *Sign in with Google* and *Sign in with email*. The email option sends a 6-digit code; there are no passwords. Signing in turns sync on.
* Once signed in, your decks, friends and games copy up to your account and down to every other device where you sign in (iPhone, iPad, the web app).
* A game is one shared record. Everyone at the table who has a Cluestone account and is linked to their seat gets the game, but it only counts in their history and stats once they approve it.
* Turning sync on for the first time on a device that already has data **merges** that data into the account rather than replacing anything.
* The work splits into six steps (6a to 6f below), each one usable on its own.

## How the pieces fit

```
 iPhone / iPad / web app
 ┌───────────────────────────────┐
 │ Screens                       │
 │ packages/db (queries)         │
 │ SQLite on the device  ◄───────┼──── always works offline
 └──────────┬────────────────────┘
            │ PowerSync client: uploads your changes, downloads everyone else's
            ▼
 PowerSync Service (cloud)  ── decides which rows each account receives ("sync streams")
            │ reads changes from
            ▼
 Supabase
   Auth      ── who you are (Apple, Google or email code)
   Postgres  ── the server copy of every synced row, guarded by row-level security
```

* **Supabase Auth** checks the Apple, Google or email sign-in and gives the app a session token.
* **Postgres** (Supabase's database) holds the server copy. **Row-level security** (RLS) is a rule on each table that says which rows an account may read or change, so even a buggy or tampered app can't touch someone else's data.
* **PowerSync** watches Postgres and streams the right rows down into each device's SQLite. Changes made on the device are queued and uploaded when online. The app keeps reading and writing local SQLite the whole time, so screens never wait on the network.

## Sign-in

### What the person sees

1. Settings › Sync shows "Sync your decks and games across devices", with *Sign in with Apple*, *Sign in with Google* and *Sign in with email*.
2. After signing in, a short "Setting up sync" screen runs the first-sign-in merge (below), then shows "Synced just now".
3. The Sync section then shows the account's name and email, *Add another sign-in method*, *Sign out* and *Delete account*.

There is no sign-in screen at launch and nothing is locked behind an account. That matches the Fan Content Policy notes in [legal.md](legal.md).

### How each button works

| | iPhone and iPad | Web app |
| --- | --- | --- |
| **Apple** | Apple's own sign-in sheet (Face ID), using `expo-apple-authentication`. The app hands Apple's token to Supabase with `signInWithIdToken`. | Supabase's redirect sign-in (`signInWithOAuth`). The page goes to Apple and comes back. |
| **Google** | Google's sign-in sheet, using `@react-native-google-signin/google-signin`, then `signInWithIdToken`. | Supabase's redirect sign-in. |
| **Email** | Type your email, get a 6-digit code by email, type the code. Same on every platform. | Same. |

Notes:

* **The email option has no password.** The app asks Supabase to send a code (`signInWithOtp`), then checks the code the person types (`verifyOtp`). The first time an address is used, this creates the account; after that it signs in. A code works for one hour, and a new one can be requested once a minute. Nothing to forget, so there's no reset-password screen. Supabase's email template is changed to show the code (`{{ .Token }}`) instead of a link, so it works the same in the iPhone app and the browser.
* **Emails need a sending service.** Supabase's built-in sender is only for testing (a few emails an hour, only to your own team's addresses). Before anyone else uses it, Supabase is connected to an email service such as Resend (free plan), sending from `cluestoneapp.com`.
* **Apple gives the person's name only on their very first sign-in.** The app saves it to the account straight away (`updateUser`). On the web Apple never gives a name, so the profile keeps whatever name the person set in Cluestone.
* **Apple's web secret expires every six months.** The web Apple button uses a secret made from a key file. Supabase stops accepting Apple web sign-ins if it isn't renewed, so set a calendar reminder. The iPhone and iPad sign-in doesn't use it.
* **App Store rule.** Apple requires Sign in with Apple when an app offers Google sign-in. We offer both, so that's covered.
* **The web app uses full-page redirects, not pop-ups.** The web app sends strict cross-origin headers so the database can run in the browser, and those headers break sign-in pop-ups.
* **Native sign-in needs a development build.** Expo Go can't run Apple's and Google's native sign-in or PowerSync's native database. From 6b on, testing on the iPhone uses an EAS development build: a private copy of Cluestone installed on your own devices, which still reloads when you save, like Expo Go does.
* **One person, two sign-in methods.** If you sign in with Apple on the iPhone and Google or an email code on the web, Supabase links them only when they share the same email address. Apple's *Hide My Email* option gives a private relay address, so they would become two separate accounts. *Add another sign-in method* (Supabase identity linking) lets you attach another method to the account you're signed in to.
* **The session** is kept in the device's secure storage and refreshes by itself. A device stays signed in until you sign out.

### Signing out and deleting the account

* **Sign out** stops sync and asks what to do with this device's copy: *Remove from this device* (for a shared iPad, say) or *Keep a copy here*. Either way the data stays safe in the account. A kept copy works like data from before signing in; signing in again later merges it back, and rows that already exist in the account (same id) are simply matched, so nothing doubles up.
* **Delete account** is required by the App Store (built in 6c). A small server function (a Supabase Edge Function) deletes the account's rows and the sign-in. For Apple sign-ins it also tells Apple to revoke the app's access, as Apple requires. In shared games, the deleted player's seats keep their name as plain text and their deck's name and art, so friends' histories and stats stay intact. Their own games that nobody else is in are deleted.
* **Export my data** (a file with your decks, friends and games) is in this milestone too, signed in or not.

## What syncs

| Kind | Tables | Who sees it |
| --- | --- | --- |
| **Yours** | `profile` (you and your friends), `app_setting` (so preferences follow you to every device), `custom_card_status`, `custom_card_role`, `deck`, `deck_revision`, `deck_entry`, `deck_card_annotation`, `deck_maybeboard_category`, `opponent_deck` | Only your account, on all your devices |
| **Shared** | `game`, `game_seat`, `game_snapshot` | Every account that is a member of that game |
| **Shown with shared games** | The player names, friend's-deck shortcuts and deck name, commander and art used at each seat | Members of that game, read-only |
| **Never syncs** | `oracle_card`, `card_printing`, `card_role_list` (downloaded from Scryfall on each device), `game.live_state` (an in-progress game's changes since the last turn) | Stays on the device |

Other players never receive your card lists, statuses, roles or card notes. They see what sat at the table: your name, the deck's name, its commander and its art.

### In-progress games

The tracker saves a snapshot at each turn boundary. Snapshots and the game row sync; the moment-to-moment `live_state` doesn't. Another device sees a game in progress as of its last completed turn, which keeps the data small. Playing one game live across several devices stays a future feature, as the build plan says.

## Server database

The Postgres tables mirror the SQLite ones in `packages/db/src/migrations.ts`, column for column, with a few additions. They live in `supabase/migrations/` in this repository, so the schema is versioned like the app code.

### Additions

* **`owner_id`** (the Supabase user id) on every table in the *Yours* group, including child tables like `deck_entry`. Repeating it on child tables keeps the security rules and sync streams short and fast. On the device it's empty until the first sign-in, when it is filled in.
* **`game.created_by`**: the account that recorded the game. It owns the game's guest seats (friends without accounts).
* **`profile.kind`** gains `account` for profiles that belong to a signed-in person. Your own profile becomes `account` at first sign-in. A device can then hold other people's account profiles from shared games, so "you" becomes "the profile whose `account_id` is the signed-in account" (or the single local profile before sign-in). The current "only one self per device" index changes to match.
* **`profile.linked_account_id`** on a friend: set when that friend accepts your invite (6e). Their games with you then become shared with them.
* **`app_setting`** gets an `id` and `owner_id` like every other synced table, with one row per account and setting name. If a setting ever needs to stay per device (a screen layout, say), it is marked device-only and skipped by sync.
* **`game_member`** (`id`, `game_id`, `user_id`, `status`, `left_at`): which accounts see a game, and whether the game counts for them. The account that recorded a game is `approved`; every other account linked to a seat is `pending` until they approve it. Database triggers keep it up to date; the app only reads its own rows, and approves or declines through `respond_to_game` and `approve_all_games`. Declining (or removing a game from your history) sets `left_at`: the game leaves your account only.
* **`invite`** (`inviter_id`, `profile_id`, `token_hash`, `expires_at`, `accepted_by`): one-time invite links. Only a hash of the link's secret is stored, and nobody can read the table directly; the functions below are the only way in.
* There is no `deck_card` table. A friend's decks reach you as friend's-deck shortcuts instead (name, commander, art and bracket, never the card list), made by `accept_invite` and kept current by `refresh_friend_decks`, with `linked_deck_id` naming the friend's real deck.

### Security rules (RLS) in plain terms

* *Yours* tables: you can read and change a row only when `owner_id` is you.
* `game`, `game_seat`, `game_snapshot`: you can read them when you're in `game_member` for that game (pending or approved). Only approved members can change the game's result, date and seats; a pending member can read it and decide. A seat's journal can be changed only by that seat's account, or by the game's creator for a guest seat. (Decided by Taylor.)
* Other people's profiles, friend shortcuts and `deck_card` rows: read-only, and only when they appear in one of your games.
* Rules get automated tests (pgTAP, Supabase's database test tool) that try to read and write as the wrong account and expect to be refused.

### Sync streams

Sync streams are PowerSync's settings file that says which rows go to which device. The real file is [`powersync/sync-config.yaml`](../powersync/sync-config.yaml), checked against the tables in CI. The first draft, kept for the idea:

```yaml
streams:
  my_decks:
    auto_subscribe: true
    query: SELECT * FROM deck WHERE owner_id = auth.user_id()
  # ...one per table in the "Yours" group, same shape

  my_games:
    auto_subscribe: true
    query: |
      SELECT * FROM game
      WHERE id IN (SELECT game_id FROM game_member WHERE user_id = auth.user_id())
  my_game_seats:
    auto_subscribe: true
    query: |
      SELECT * FROM game_seat
      WHERE game_id IN (SELECT game_id FROM game_member WHERE user_id = auth.user_id())
  # game_snapshot, and the profiles, friend's-deck shortcuts and deck_card rows
  # referenced by those seats, follow the same pattern
```

### When two devices change the same thing

PowerSync's default is that the last change to reach the server wins, row by row. Cluestone's tables are already small rows (one per seat, card annotation or snapshot), so two people rarely edit the same row: journals are per seat, and each player edits their own. Deck revisions that a game has used never change. That's enough for the first release; nothing needs a merge screen beyond first sign-in.

## On the device

Today `packages/db` talks to `expo-sqlite`. PowerSync brings its own SQLite (OP-SQLite on iPhone and iPad, WebAssembly SQLite in the browser), so the app switches to it:

* **Keep the current tables.** PowerSync's *raw tables* let us keep our own SQLite tables, migrations, checks and indexes, instead of PowerSync's generated ones. Triggers record each local change for upload.
* **A small adapter** gives PowerSync's database the same four methods `packages/db` already uses (`execAsync`, `getFirstAsync`, `getAllAsync`, `runAsync`), and turns our `BEGIN`/`COMMIT` blocks into PowerSync write transactions. The queries and tests in `packages/db` stay as they are.
* **Foreign keys across owners** (a seat pointing to another person's deck revision) are dropped, because that row is never on your device. Foreign keys within your own data stay, as `DEFERRABLE INITIALLY DEFERRED`, so rows can arrive in any order.
* **No uploads without an account.** The change-recording triggers are added only when sync is turned on, so a device that never signs in queues nothing.
* **The web app** uses PowerSync's web package, which works with React Native Web but is in beta. 6b proves it works on the web before anything else depends on it.

## First sign-in on a device

This is the part most likely to surprise people, so it gets its own screen and tests.

**A. A new account** (the first device you sign in on): everything on the device uploads. Your profile becomes your account profile. Nothing to decide.

**B. An account that already has data** (your second device): the app downloads the account first, then merges what's on this device into it:

| What | How it merges |
| --- | --- |
| Your profile | The account's profile wins; this device's rows are moved onto it. |
| Friends | Same name (letter case and curly quotes ignored, as in the Obsidian import) = same friend. |
| Friend's-deck shortcuts | Same friend and same deck name = same shortcut. |
| Your decks | Same name = probably the same deck. The screen lists these pairs with *Merge* (keep the account's list, move this device's games and notes onto it) or *Keep both*. Decks with no match upload as they are. |
| Card notes, statuses and roles | On a merged deck, kept from both; where both have a note on the same card, both notes are kept, one after the other. |
| Games | Same id = same game, skipped. Different games upload. |

**C. Signing in on a device with no data** is just a download.

The screen ends with a short report, like the Obsidian import's: "12 games added, 2 decks merged, 1 friend added".

### The Obsidian import

Imported games already get stable ids: the tracker's own id, or one made from the note's path. So importing the same vault on two devices and then syncing gives one copy of each game, not two. Milestone 5's deck import should use the same idea (an id made from the deck note's path), so that decks imported on two devices also line up. Decks you set up by hand in the app before syncing are matched by name, as in the table above.

## Shared games and friends

**Today:** a friend is a guest profile on your device. Games you record are yours.

**With accounts (6e):**

1. **Invite.** On a friend's page, *Invite* makes a one-time link (valid for 7 days; links made earlier keep working until one is accepted) and opens the share sheet. The link looks like `https://cluestone.app/invite/…`; the address comes from one setting (`EXPO_PUBLIC_INVITE_URL`, in `apps/mobile-web/src/sync/config.ts`), so moving to another domain is a one-line change. The link opens the web app, or `cluestone://invite/…` in the app.
2. **Accept.** The friend opens it, sees who invited them and how many games are waiting, signs in (or creates an account) and taps *Accept*. If they already have a friend entry for you, they can connect that one instead of a new one.
3. **Friends both ways.** Accepting links your friend entry to their account, and gives *them* a friend entry for *you* (linked to your account) with your decks as shortcuts: name, commander, art and bracket, never your card lists. Archived decks are left out. New decks, renames and art changes reach them when they open Friends.
4. **Approval.** A game someone else logged shows up for you as *waiting for your approval*. It stays out of your history, stats and deck records until you approve it. *Approve all* takes a whole backlog at once (the games you logged together before the invite). *Decline* takes the game out of your account only: it stays exactly as it was for whoever logged it, and it doesn't come back. This applies to every game someone else logs with you in it, now and later, so nobody can add made-up games to your record.
5. **Editing.** If anyone changes a game's result, date or seats after the others approved it, everyone else's approval goes back to *pending*: the game leaves their stats until they approve the change. Notes (journals) and other details don't need approval. (Decided by Taylor, 2026-12-28.)
6. **Matching decks.** The shortcuts a friend saved for you appear under *Decks your friends saved for you* on the review page. You match each to one of your real decks, or tap *I don't have it yet: make this deck*, which creates a deck with the shortcut's name, art, bracket and commander (the card list is yours to fill in). Once matched, approved games with that shortcut count for your deck's record. Which list was played isn't known, so they count overall but not for a single revision.

From then on, when you seat a connected friend in the tracker, the game is shared with them as soon as it syncs, waiting for their approval. Friends who never sign up stay guests, and their games stay yours alone.

**How this looks on a device.** Your database also holds rows other accounts own (their friend entries and shortcuts used at a shared game). Each profile carries `owner_id`, so your friends list and decks show only your own, and the friend entry linked to your account (`linked_account_id`) counts as *you* in a game. Signing out removes what other people shared, so a different account signing in later never inherits it.

**Removing a shared game:** *Remove from my history* takes the game off your account only; the other members keep it. When the last member removes it, it's deleted for good. Nobody can delete a shared game for everyone else.

## Milestones

Each step ends with something you can try, and the app keeps working with no account throughout.

* **6a. Server.** Supabase project, `supabase/migrations/` with all tables, security rules and their tests, PowerSync instance connected to it with the sync streams. *Try it:* the tables and rules are visible in the Supabase dashboard; the rule tests pass in CI. *Built:* all tables except `deck_card` and invites, which come with 6e. `game_member` and its triggers are already in, since the game security rules need them.
* **6b. Device database on PowerSync, sync off.** Swap `expo-sqlite` for PowerSync's SQLite through the adapter, on iPhone, iPad and web. Move testing on the phone to an EAS development build. *Try it:* the app behaves exactly as today, all tests pass, and the data from before the switch is still there. *Built:* `fromPowerSync` in `packages/db` (transactions now go through `db.transaction(async (tx) => …)` instead of `BEGIN`/`COMMIT`), the db tests also run on PowerSync's Node database in CI, and the web app copies the old expo-sqlite data across on first start. PowerSync's schema is still empty: the raw-table declarations and change-recording triggers come with 6d.
* **6c. Sign-in.** Email code, Apple and Google on iPhone, iPad and web (email first, since it needs the least setup); account section in Settings; sign out; add another sign-in method; delete account. *Try it:* sign in and out on each platform. *Built:* Apple and Google (native sheets on iPhone and iPad through `expo-apple-authentication` and `@react-native-google-signin/google-signin`, full-page redirects on the web; buttons only show for providers the server has turned on), *Add another sign-in method* and *Remove* (Supabase manual identity linking), and *Delete account* (`supabase/functions/delete-account`, which revokes Apple's access with a fresh authorization code from Apple's sheet on iPhone and iPad, and `migrations/20261215160000_delete_account.sql`, which deletes games nobody else has and hands shared games to the remaining players: the player becomes their guest and the deck a friend's-deck shortcut with its name, commander and art). The web can't show Apple's sheet, so deleting there can't revoke Apple's access; the app tells the person how to remove it in their Apple ID settings. Before that: Settings › Sync with the email-code flow (`apps/mobile-web/src/sync`, `components/sync/sync-card.tsx`), sign out, the session kept in localStorage on the web and in the Keychain (`expo-secure-store`) on iPhone and iPad, and code-showing email templates (`supabase/templates/code-email.html`, used by the local stack; the hosted project's are set by hand).
* **6d. Personal sync and first-sign-in merge.** Your decks, friends and games sync between your own devices; merge screen and report. *Try it:* edit a deck on the iPhone and see it on the web. *Built so far:* migration 7 (foreign keys checked at the end of each transaction, `app_setting` gets an `id`, a local-only `sync_state` table), raw-table declarations and change-recording triggers (`packages/db/src/sync-tables.ts`), upload to Supabase and first-sign-in setup for a new account, a fresh device and a returning device (`packages/sync`), the PowerSync connector and Settings › Sync status (`apps/mobile-web/src/sync`). The upload code is tested against a real local Supabase (`packages/sync/test/server.test.ts`, opt-in) and the app's column list is checked against the server tables in CI. The merge (`packages/sync/src/merge.ts`) follows the table below: it rewrites this device's ids to the account's, adds the account's matched deck and latest list as stand-ins until the download, shows a Merge / Keep both screen for same-name decks, and reports what it did; tested against a real local Supabase. One simplification: a merged deck keeps the account's card list and drops this device's own list history, so this device's games point at the account's latest list.
* **6e. Friends and shared games.** *Try it:* invite a friend from your play group, have them accept, and approve a shared game on their phone. *Built:* migration `20261228160000_friends_and_approval.sql` (invites, `accept_invite`, two-way friends and deck shortcuts, `game_member.status`, `respond_to_game`, `approve_all_games`, `link_opponent_deck`, approval reset on edits, tests in `supabase/tests/database/04_friends.test.sql`), the `my_memberships` sync stream, device migration 12 (`profile.owner_id`, `profile.linked_account_id`, `game_member`), the invite dialog on Friends, the accept page (`/invite/<secret>`), the review page (*Games to approve* and *Decks your friends saved for you*), and approval-aware history and stats in `packages/db/src/shared.ts`. How to try it and put it on production: [friends-rollout.md](friends-rollout.md). Not built: universal links (an https link opening the installed app directly) and push notifications for new invites or games.
* **6f. Finish.** Export my data, sync status and error messages, offline testing, privacy policy draft and App Store privacy label answers (handed to Milestone 7).

## Setup you'll need to do

These need your accounts, so they're yours. Each will come with step-by-step instructions in `docs/getting-started.md` when we reach it; this list is so you know what's coming. Keys and secrets never go in the repository: the app reads public keys from environment settings, and secret keys go only into the Supabase and PowerSync dashboards.

**Before 6a**

1. **Bundle ID: `com.aettic.cluestone`** (decided). Apple, Google and Supabase all use it, and it can't change once the app is on the App Store. It goes into `app.json` in 6b.
2. **Create a Supabase account and a project** named something like `cluestone-dev`, in the region closest to you. Save the database password in your password manager. Copy the project's URL and *publishable* key for the app. The free plan allows two projects; we'll make a separate `cluestone` project for the real release later, so testing never touches real data.
3. **Create a PowerSync account and instance**, connect it to the Supabase project (the setup screen walks through it: it needs a database connection string and a one-line command run in Supabase's SQL editor), and turn on *Supabase authentication*.

**Before 6c**

4. **Email codes:** in Supabase › Authentication › Email Templates, change *Magic link* and *Confirm signup* to show `{{ .Token }}` (the code) instead of a link. This works for testing with your own address straight away. Before inviting anyone else, create a free account with an email service such as Resend, verify `cluestoneapp.com` there (it gives you a few DNS records to add at your domain registrar), and enter its details in Supabase › Authentication › SMTP Settings.
5. **Apple Developer** (developer.apple.com, Certificates, Identifiers & Profiles):
   * Register an **App ID** with the bundle ID from step 1 and turn on *Sign in with Apple*.
   * For the web app: create a **Services ID**, add `cluestoneapp.com` and the Supabase callback address (`https://<your-project>.supabase.co/auth/v1/callback`), then create a **key** with Sign in with Apple, download the `.p8` file once, and keep it safe.
   * In Supabase › Authentication › Sign In / Providers › Apple: turn it on, put the Services ID first and the bundle ID second in *Client IDs*, and paste the secret made from the key. Set a reminder to renew the secret in six months.
6. **Google Cloud** (console.cloud.google.com):
   * Create a project, then set up the **OAuth consent screen** (Google Auth Platform): app name Cluestone, your support email, and the `openid` scope. Google asks for a privacy policy link and a home page before it shows your app's name and logo to everyone; until then it can run in testing mode with your play group added as test users.
   * Create two **OAuth client IDs**: *Web application* (with the Supabase callback address as a redirect) and *iOS* (with the bundle ID).
   * In Supabase › Providers › Google: turn it on, put the web client ID first and the iOS client ID second, add the web client's secret, and turn on *Skip nonce check* (needed for Google's iPhone sign-in).
7. **Supabase › Authentication › URL Configuration:** add `cluestone://` (the app's own link scheme), `http://localhost:8081` (the web app on your Mac) and the web app's real address as redirect URLs.
8. **EAS development build:** install the `eas` command, sign in with your Expo account, register your iPhone and iPad, and build once. Instructions will come with 6b.

**Before 6e**

9. **Invite links' domain.** Links use `cluestone.app` (moved from `cluestoneapp.com` on 2026-12-30, which now redirects); change `EXPO_PUBLIC_INVITE_URL` (in `eas.json` for the app, in the web build's environment for the web app) when it moves. Opening an https link straight in the installed app (universal links) needs the domain's associated-domains file and an app rebuild, so links open the web app for now.
10. **Web hosting for `cluestoneapp.com`** (by 6e). For now the domain alone is enough: email sending and Apple's setup only need DNS records. Invite links and the web app need the domain to serve pages, so hosting (a free static host such as Cloudflare Pages, Netlify or Vercel) is set up then.

## Costs

Both services' free plans comfortably cover you and a play group: PowerSync's free plan includes 2 GB synced a month and 50 devices online at once, and Cluestone's data is small (a deck list is a few kilobytes). Two catches:

* Free projects **pause after about a week with no activity** (both Supabase and PowerSync). Nothing is lost; you resume them from the dashboard. It will mostly happen during quiet development weeks.
* If Cluestone grows past the free plans, PowerSync's next plan starts at $49 a month, and Supabase's paid plan adds a monthly fee too. Donations could cover that. PowerSync can also be self-hosted later if needed.

## Decisions

Taylor's answers to the plan's open questions, 2026-12-14. They're written into the sections above too.

1. **Bundle ID:** `com.aettic.cluestone`.
2. **Google on iPhone and iPad:** Google's own sign-in sheet, not a browser sheet.
3. **Signing out:** ask whether to remove this device's copy or keep it.
4. **Editing shared games:** any member can change the result, date and seats; only a seat's own player edits that seat's journal.
5. **Removing a shared game:** removes it from your account only; it's gone once the last member removes it.
6. **Deleting an account:** that player's name (as plain text) and deck art stay in other people's games.
7. **Invites:** a link.
8. **App settings:** sync with the account, so they're the same on every device.
9. **Web domain:** `cluestoneapp.com`. Only the domain is needed for now; web hosting comes with invites (6e) and the web app's release.
10. **Claiming a deck the friend doesn't have yet:** creates a deck for them with the name, commander, art and bracket from the shortcut; the card list is theirs to fill in (Taylor, 2026-12-28).
11. **Games someone else logs need the player's approval** before they count in that player's history or stats; declining leaves the game intact for whoever logged it (Taylor, 2026-12-28).
12. **Edits after approval** send everyone else's approval back to pending (Taylor, 2026-12-28).
13. **Friendship works both ways:** accepting an invite adds the inviter, and their decks as shortcuts, as a friend in the accepting account (Taylor, 2026-12-28).

## Sources

* Supabase: [Social sign-in with Expo](https://supabase.com/docs/guides/auth/quickstarts/with-expo-react-native-social-auth), [Sign in with Apple](https://supabase.com/docs/guides/auth/social-sign-in/auth-apple), [Login with Google](https://supabase.com/docs/guides/auth/social-login/auth-google), [Identity linking](https://supabase.com/docs/guides/auth/auth-identity-linking), [Email codes (passwordless)](https://supabase.com/docs/guides/auth/auth-email-passwordless), [Project pausing](https://supabase.com/docs/guides/platform/free-project-pausing)
* PowerSync: [React Native and Expo SDK](https://docs.powersync.com/client-sdks/reference/react-native-and-expo), [React Native Web support](https://docs.powersync.com/client-sdks/frameworks/react-native-web-support), [Raw tables](https://docs.powersync.com/client-sdks/advanced/raw-tables), [Sync streams](https://docs.powersync.com/sync/overview) and [stream queries](https://docs.powersync.com/sync/streams/queries), [Pricing](https://powersync.com/pricing)

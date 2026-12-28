# Supabase: the sync server's database

Cluestone's server copy of synced data, for accounts and sync (milestone 6, see
[docs/accounts-and-sync-plan.md](../docs/accounts-and-sync-plan.md)). The app works
fully without it; nothing here runs on the device.

* `migrations/`: the tables, the game-sharing triggers, the security rules and
  PowerSync's publication, in the order they run. Never edit one that has been
  pushed to a real project; add a new file (`npx supabase migration new <name>`).
* `tests/database/`: pgTAP tests that sign in as different accounts and check what
  each may read and change. CI runs them on every pull request.
* `functions/delete-account/`: the Edge Function behind Settings › Sync › Delete
  account (deployed with `npx supabase functions deploy delete-account --no-verify-jwt`;
  its Apple secrets are listed in docs/getting-started.md, step 9).
* `config.jsonc`: settings for the local copy started by `npx supabase start`.
  The hosted project's settings live in its dashboard.

Setting up the hosted project by hand is explained step by step in
[docs/getting-started.md](../docs/getting-started.md#set-up-the-sync-server).

## How the tables relate to the device

The tables mirror `packages/db/src/migrations.ts` column for column, with these
differences (all explained in the migration comments):

* Every table in the "yours" group has `owner_id`, filled in from the signed-in
  account. Child rows repeat it, and two-column foreign keys make sure it matches
  the parent's.
* `profile.kind` is `account` or `guest`: the device's `self` profile becomes the
  account profile at first sign-in, before anything uploads.
* `app_setting` has an `id` and `owner_id`, with one row per account and key.
* `game.created_by` (who recorded it) and `game_member` (who sees it) are new.
  `game.live_state` is not on the server.
* Ids are `uuid`, flags are `boolean` and `played_on` is a `date`. PowerSync sends
  these to the device as the same text, 1/0 and `YYYY-MM-DD` the app uses.
  Timestamps and JSON stay text so they come back exactly as written.

## Notes for the upload code (step 6d)

* Upload new rows with insert and changes with update (PowerSync's PUT and PATCH),
  not upsert for everything: the seat guard checks the journal on insert, so an
  upsert of another player's seat would be refused even with the journal unchanged.
* Deleting a game is "remove from my history": the server keeps the row while
  other members still have it, and reports zero rows deleted. That's expected.
* Foreign keys between a person's own rows are deferred to the end of each
  transaction, so a batch of rows can arrive in any order if it is uploaded in one
  transaction (for example through a database function). Single-row requests must
  arrive parent first.
* `profile.linked_account_id` can't be set by the app; `accept_invite` sets it (step 6e).

## Friends and shared games (step 6e)

These are database functions the app calls with `supabase.rpc(...)`; each changes
something that belongs to two accounts, so the app can't write it directly.

| Function | What it does |
| --- | --- |
| `create_invite(friend)` | Makes a one-time link for the friend entry (7 days); returns the secret. Earlier unused links keep working (the newest 5 are kept). Only a hash is stored. |
| `preview_invite(token)` | Who invited you and how many games wait. Works signed out. |
| `accept_invite(token, existing_friend)` | Links the inviter's friend entry to you, and adds the inviter and their decks as a friend in your account. |
| `refresh_friend_decks(friend)` | Brings a connected friend's decks up to date as shortcuts. |
| `link_opponent_deck(shortcut, target_deck)` | The friend a shortcut stands for matches it to their real deck. |
| `respond_to_game(game, approve)` / `approve_all_games()` | Approve a game someone else logged, or decline it (it leaves your account only). |

A game's members are `pending` until they approve it; only approved members can
change it, and changing its result, date or seats sends the others back to
`pending` (`private.reset_approvals`). `cluestone.server_write` is a setting these
functions turn on for their own transaction so they can set columns the app can't.

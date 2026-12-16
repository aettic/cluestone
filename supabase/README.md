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
* `profile.linked_account_id` can't be set by the app; accepting an invite (step 6e)
  will set it from a server function.

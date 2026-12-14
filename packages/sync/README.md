# @cluestone/sync

How the app talks to the account: what a change looks like on the server (`upload.ts`), and
the first-sign-in decisions plus turning sync on and off (`engine.ts`). The pieces that need
React or the sign-in session (the PowerSync connector, the provider, Settings › Sync) live in
`apps/mobile-web/src/sync`; the list of synced tables and the triggers that record changes live in
`packages/db/src/sync-tables.ts`.

Tests: `npm test --workspace packages/sync` runs the unit tests. Two more files run only when asked:

* `test/server.test.ts` runs the upload code against a real Supabase. Start the local stack
  (`npx supabase start --exclude storage-api,imgproxy,realtime,studio,edge-runtime,logflare,vector,supavisor,postgres-meta`),
  then `SUPABASE_TEST_URL=http://127.0.0.1:54321 SUPABASE_TEST_KEY=<publishable key> npx vitest run`.
* `test/columns.test.ts` checks the synced columns against the server tables (CI runs it):
  `SYNC_TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres npx vitest run`.

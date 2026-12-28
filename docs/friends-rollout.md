# Rolling out friends and shared games (step 6e)

How to try the friends flow on the development project with two accounts, and the order to put it on production.

## Try it on the development project

1. In the dev Supabase project's SQL editor, run `supabase/migrations/20261228160000_friends_and_approval.sql`. In the dev PowerSync instance, paste the updated `powersync/sync-config.yaml` (it adds the `my_memberships` stream) and deploy.
2. In `apps/mobile-web/.env.local` add `EXPO_PUBLIC_INVITE_URL=http://localhost:8081`. Without it, invite links point at the live site. Run `npm run web`; it uses the dev project by default.
3. Open the app in a normal window and sign in as account A. Open it in a private window and sign in as account B (a second email, such as `you+b@gmail.com`).
4. As A: add a friend "Olivia" with a deck, then log a game with her under Games › Log game.
5. As A: Friends › **Invite** next to Olivia, then **Copy link**.
6. As B: open the link in the private window and tap **Accept**. A is now a friend in B's account, with A's decks as shortcuts.
7. As B: Games shows "1 game waiting for your approval". It is not in B's history or stats yet. Open it, then try **Approve all**. Log a second game as A and try **Decline**: it disappears for B and stays for A.
8. As B: under *Decks your friends saved for you*, match the deck to one of B's decks, or tap *I don't have it yet: make this deck*. The approved game now counts in that deck's record.
9. As A: change the first game's result. B's copy goes back to waiting for approval.

## Putting it on production

Do these in order, and don't invite anyone until every person involved is on the new build (see the warning below).

1. Run the migration on the production Supabase project (SQL editor). It only adds columns and tightens who can change a game that is still waiting for approval, so older builds keep working.
2. Deploy the updated `powersync/sync-config.yaml` in the PowerSync dashboard. **To undo it,** paste the previous version back (it's in git history: `git show main:powersync/sync-config.yaml`) and deploy again.
3. Open the old TestFlight build, edit a deck, and check the change appears on the web (and the other way). If sync misbehaves, undo step 2.
4. Merge the PR (the web app deploys on merge) and ship a new TestFlight build.

**Old builds and shared games.** An old build doesn't know about other accounts' rows. If it ever receives another account's game (because its owner accepted an invite, or a connected friend logged a game with them), it stores the other account's profile as a second "you" and sync stalls. Nothing is lost on the server, but that person must update. So: invite and accept only between people on the new build.

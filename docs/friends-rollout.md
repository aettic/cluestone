# Rolling out friends and shared games (step 6e)

How to try the friends flow on the development project with two accounts, and the order to put it on production.

## Try it on the development project

1. In the dev Supabase project's SQL editor, run `supabase/migrations/20261228160000_friends_and_approval.sql`, then `20261228170000_invites_keep_earlier_links.sql`, then `20261228180000_friends_accept_again_and_dedupe.sql` (run only the ones you haven't yet, in this order). In the dev PowerSync instance, paste the updated `powersync/sync-config.yaml` (it adds the `my_memberships` stream) and deploy.
2. In `apps/mobile-web/.env.local` add `EXPO_PUBLIC_INVITE_URL=http://localhost:8081`. Without it, invite links point at the live site. Run `npm run web`; it uses the dev project by default.
3. Open the app in a normal window and sign in as account A. Open it in a private window and sign in as account B (a second email, such as `you+b@gmail.com`).
4. As A: add a friend "Olivia" with a deck, then log a game with her under Games › Log game.
5. As A: Friends › **Invite** next to Olivia, then **Copy link**.
6. As B: open the link in the private window and tap **Accept**. A is now a friend in B's account, with A's decks as shortcuts.
7. As B: Games shows "1 game waiting for your approval". It is not in B's history or stats yet. Open it, then try **Approve all**. Log a second game as A and try **Decline**: it disappears for B and stays for A.
8. As B: under *Decks your friends saved for you*, match the deck to one of B's decks, or tap *I don't have it yet: make this deck*. The approved game now counts in that deck's record.
9. As A: change the first game's result. B's copy goes back to waiting for approval.

## Check that the older-build guard works

Older builds must never be sent other accounts' games. The new app says `shared_games = 'yes'` when it connects, and `powersync/sync-config.yaml` sends shared games (`my_games`) and each phone's approval list (`my_memberships`) only to builds that say so. Your own games (`my_own_games`) go to everyone. It only protects older builds; who may see which game is still decided by the security rules.

On the development project, after the steps above:

1. **The flag gets through.** In the step where B accepts, B's games and the "waiting for your approval" banner appear. That shows the new app's flag reaches the sync service.
2. **The gate is live.** In the dev PowerSync dashboard, change `'yes'` to `'no'` in the two places it appears (in `my_games` and `my_memberships`) and deploy. Reconnect B (close and reopen the tab). B's shared game and banner disappear, while games B recorded herself stay: that is what an older build sees. Put `'yes'` back and deploy.
3. **If the flag isn't getting through**, you'll see step 2's picture even with `'yes'` in the config: B never gets A's games or the banner after accepting, and Accept seems to work but nothing arrives. Check that the deployed config has `'yes'` in both places, that B is on the new build (an old tab or app shows this too), and that B signed out and in again after you deployed (the flag is sent when the app connects).

## Putting it on production

Do these in order, and don't invite anyone until every person involved is on the new build (see the warning below).

1. Run all three migrations on the production Supabase project (SQL editor), `20261228160000_friends_and_approval.sql` then `20261228170000_invites_keep_earlier_links.sql`, then `20261228180000_friends_accept_again_and_dedupe.sql`. They only adds columns and tightens who can change a game that is still waiting for approval, so older builds keep working.
2. Deploy the updated `powersync/sync-config.yaml` in the PowerSync dashboard. **To undo it,** paste the previous version back (it's in git history: `git show main:powersync/sync-config.yaml`) and deploy again.
3. Open the old TestFlight build, edit a deck, and check the change appears on the web (and the other way). If sync misbehaves, undo step 2.
4. Merge the PR (the web app deploys on merge) and ship a new TestFlight build.

**Old builds and shared games.** An old build doesn't know about other accounts' rows, and would store another account's profile as a second "you" and stall. The guard above keeps those rows from older builds, so a tester who hasn't updated just doesn't see shared games yet; their own decks and games sync as before. Still, wait for people to update before inviting them. One rare case isn't covered: if a friend edits a seat in *your* game to point at their own deck, an older build of yours can't use that seat and ignores it.

## Resetting dev test data for a retest

In the dev SQL editor, replace the two emails and run. It disconnects the two accounts and removes their invites and the friend's copy of your decks; your own decks and games stay.

```sql
do $$
declare me uuid := (select id from auth.users where email = 'YOUR-EMAIL');
        them uuid := (select id from auth.users where email = 'FRIEND-EMAIL');
begin
  perform set_config('cluestone.server_write', 'on', true);
  delete from public.invite where inviter_id in (me, them);
  delete from public.game_member where user_id = them and game_id in (select game_id from public.game_member where user_id = me);
  delete from public.opponent_deck where owner_id = them
    and guest_profile_id in (select id from public.profile where owner_id = them and linked_account_id = me);
  delete from public.profile where owner_id = them and linked_account_id = me;
  update public.profile set linked_account_id = null where owner_id = me and linked_account_id = them;
end $$;
```

Decks of the friend saved in your account stay as shortcuts. A duplicate pair (hand-made and automatic) is merged the next time you open Friends.

The sync config also changed after the first deploy (friends' saved decks now come down before any shared game, and seats may name decks a device doesn't have), so paste the current `powersync/sync-config.yaml` again and deploy. The app needs this branch's build too (device database version 13). After a deploy, PowerSync rebuilds its copy of the data first and may keep sending the old rows for a few minutes, so if nothing changes, wait and reload.

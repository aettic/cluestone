# Sharing a deck by link

In a deck's ⋮ menu, **Share link** makes a link like `https://cluestone.app/deck/<64 hex characters>`. Anyone who opens it, signed in or not, sees a read-only copy of the deck on the web app: name, art, owner's display name, bracket, overview, the commanders and the current cards (grid or list). The maybeboard stays out.

* **Live, not a snapshot.** The page reads the deck's current revision each time it opens, so your edits show up for people with the link.
* **What leaves your account.** Name, art, bracket, colors, overview, tags, your display name and the current revision's cards. Never notes, statuses, roles, primer or game history.
* **Stopping.** *Stop sharing* deletes the link; it stops working at once. Sharing again makes a new link.
* **Needs sync.** The deck must have reached your account first (otherwise the dialog says to wait for sync).

How it works: migration `20261231210000_deck_share_links.sql` adds `deck_share` (no direct access for apps) and four functions: `share_deck`, `unshare_deck`, `deck_share_token` (signed in) and `get_shared_deck` (open to signed-out visitors, so the secret in the link is the only key). Tests: `supabase/tests/database/06_deck_share.test.sql`. The page is `apps/mobile-web/src/app/deck/[token].tsx`; card images come from Scryfall like everywhere else.

To put it on production, run the migration in the production Supabase SQL editor. Older builds are unaffected.

# Sharing a deck by link

In a deck's ⋮ menu, **Share link** makes a link like `https://cluestone.app/deck/<64 hex characters>`. Anyone who opens it, signed in or not, sees the deck page, read-only (the same banner, header, commanders, stats, filter, sort, grid and list, and card view, built from the deck page's own components): name, art, owner's display name, bracket, overview, the primer (when there is one), the commanders, the current cards (grid or list) and a Roles list (which cards fill each role, with the owner's role names). The maybeboard stays out.

* **Live, not a snapshot.** The page reads the deck's current revision each time it opens, so your edits show up for people with the link.
* **What leaves your account.** Name, art, bracket, colors, overview, primer, tags, your display name, the current revision's cards, each card's roles you added or removed, and your role settings (renamed roles, Scryfall tag roles, which roles show). Never card notes, card statuses or game history. The visitor's browser looks up the default roles from Scryfall, as the app does (the first visit takes a while).
* **Stopping.** *Stop sharing* deletes the link; it stops working at once. Sharing again makes a new link.
* **Needs sync.** The deck must have reached your account first (otherwise the dialog says to wait for sync).

How it works: migration `20261231210000_deck_share_links.sql` adds `deck_share` (no direct access for apps) and four functions: `share_deck`, `unshare_deck`, `deck_share_token` (signed in) and `get_shared_deck` (open to signed-out visitors, so the secret in the link is the only key). Tests: `supabase/tests/database/06_deck_share.test.sql`. The page is `apps/mobile-web/src/app/deck/[token].tsx`; card images come from Scryfall like everywhere else.

To put it on production, run the migration in the production Supabase SQL editor. Older builds are unaffected.

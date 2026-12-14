-- PowerSync reads changes from Postgres through a "publication" that must be named
-- powersync. It lists the tables PowerSync watches: every synced table, plus
-- game_member, which the sync streams use to decide who receives each game.
--
-- When a later migration adds a table that should sync, add it here too with
--   alter publication powersync add table public.<name>;
--
-- PowerSync's own database user (powersync_role) is made by hand in the Supabase
-- SQL editor, because it has a password: see docs/getting-started.md.

create publication powersync for table
  public.profile,
  public.custom_card_status,
  public.custom_card_role,
  public.app_setting,
  public.deck,
  public.deck_revision,
  public.deck_entry,
  public.deck_maybeboard_category,
  public.deck_card_annotation,
  public.opponent_deck,
  public.game,
  public.game_seat,
  public.game_snapshot,
  public.game_member;

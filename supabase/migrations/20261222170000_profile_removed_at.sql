-- A friend who played in saved games is hidden instead of deleted, so the game history keeps their name.
alter table public.profile add column removed_at text;

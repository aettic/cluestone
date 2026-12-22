-- A friend's deck can have a second commander (Scryfall printing id), so the tracker can show both.
alter table public.opponent_deck add column partner_commander text;

-- A player's picture (the printing whose art shows in a circle) and color (a seat color: named or #rrggbb).
alter table public.profile add column art text;
alter table public.profile add column color text;

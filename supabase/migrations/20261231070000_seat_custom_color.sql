-- A seat's color is one of the six named colors or a custom #rrggbb picked on the color wheel.
alter table public.game_seat drop constraint game_seat_color_check;
alter table public.game_seat add constraint game_seat_color_check
  check (color in ('red', 'orange', 'yellow', 'green', 'blue', 'purple') or color ~ '^#[0-9a-f]{6}$');

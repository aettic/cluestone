-- Accepting twice, and never listing a friend's deck twice.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'taylor@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'olivia@example.com');

create function pg_temp.sign_in(account uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', account, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create function pg_temp.sign_out() returns void language sql as $$
  reset role;
  select set_config('request.jwt.claims', '', true);
$$;

-- Olivia already has a Goblins deck (commander krenko) and an Elfball deck.
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
insert into profile (id, kind, account_id, display_name, created_at, updated_at) values
  ('b0000000-0000-4000-8000-000000000002', 'account', 'bbbbbbbb-0000-4000-8000-000000000002', 'Olivia', 'x', 'x');
insert into deck (id, profile_id, name, created_at, updated_at) values
  ('b0000000-0000-4000-8000-0000000000d1', 'b0000000-0000-4000-8000-000000000002', 'Goblins', 'x', 'x'),
  ('b0000000-0000-4000-8000-0000000000d2', 'b0000000-0000-4000-8000-000000000002', 'Elfball', 'x', 'x');
insert into deck_revision (id, deck_id, number, created_at) values
  ('b0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000d1', 1, 'x'),
  ('b0000000-0000-4000-8000-0000000000e2', 'b0000000-0000-4000-8000-0000000000d2', 1, 'x');
insert into deck_entry (id, revision_id, printing_id, quantity, commander) values
  ('b0000000-0000-4000-8000-0000000000f1', 'b0000000-0000-4000-8000-0000000000e1', 'krenko', 1, true),
  ('b0000000-0000-4000-8000-0000000000f2', 'b0000000-0000-4000-8000-0000000000e2', 'maralen', 1, true);
select pg_temp.sign_out();

-- Taylor made shortcuts by hand for Olivia, and a game that uses the Goblins one.
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
insert into profile (id, kind, account_id, display_name, created_at, updated_at) values
  ('a0000000-0000-4000-8000-000000000001', 'account', 'aaaaaaaa-0000-4000-8000-000000000001', 'Taylor', 'x', 'x');
insert into profile (id, kind, display_name, created_at, updated_at) values
  ('a0000000-0000-4000-8000-0000000000b2', 'guest', 'Someone', 'x', 'x');
insert into opponent_deck (id, guest_profile_id, name, commander, created_at, updated_at) values
  ('a0000000-0000-4000-8000-0000000000c1', 'a0000000-0000-4000-8000-0000000000b2', 'Goblins', 'krenko', 'x', 'x'),
  ('a0000000-0000-4000-8000-0000000000c2', 'a0000000-0000-4000-8000-0000000000b2', 'Elfball', 'maralen', 'x', 'x');
insert into game (id, played_on, status, winner_seat, seat_count, created_at, updated_at)
  values ('00000000-0000-4000-8000-000000000001', '2026-12-13', 'completed', 1, 2, 'x', 'x');
insert into game_seat (id, game_id, seat, profile_id, color) values
  ('00000000-0000-4000-8000-0000000000a0', '00000000-0000-4000-8000-000000000001', 0, 'a0000000-0000-4000-8000-000000000001', 'red');
insert into game_seat (id, game_id, seat, profile_id, opponent_deck_id, color) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000001', 1, 'a0000000-0000-4000-8000-0000000000b2', 'a0000000-0000-4000-8000-0000000000c1', 'blue');
create temp table token as select create_invite('a0000000-0000-4000-8000-0000000000b2') as value;
grant all on token to public;
select pg_temp.sign_out();

-- Olivia accepts, and again.
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
create temp table first as select accept_invite((select value from token)) as result;
select lives_ok(format('select accept_invite(%L)', (select value from token)), 'Accepting again works');
select is((select accept_invite((select value from token))), (select result from first), 'and gives the same answer');
select is((select status from preview_invite((select value from token))), 'accepted', 'The link previews as already accepted for Olivia');
select pg_temp.sign_out();
set local role anon;
select is((select status from preview_invite((select value from token))), 'used', 'and as used for everyone else');
reset role;

-- Taylor's hand-made Goblins became Olivia's real deck's shortcut; no second Goblins.
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select is((select count(*)::int from opponent_deck where name = 'Goblins'), 1, 'Taylor has one Goblins');
select is((select linked_deck_id from opponent_deck where name = 'Goblins'), 'b0000000-0000-4000-8000-0000000000d1'::uuid, 'and it is matched to Olivia''s deck');
select is((select id from opponent_deck where name = 'Goblins'), 'a0000000-0000-4000-8000-0000000000c1'::uuid, 'It is the one Taylor made, so the game keeps it');
select is((select opponent_deck_id from game_seat where seat = 1), 'a0000000-0000-4000-8000-0000000000c1'::uuid, 'The game still uses it');
select is((select count(*)::int from opponent_deck where name = 'Elfball'), 1, 'Elfball is there once too');
select is((select count(*)::int from profile where display_name = 'Someone'), 1, 'The friend keeps the name Taylor gave');

-- A copy that already exists (made by an older version) is folded into the hand-made one.
select pg_temp.sign_out();
insert into opponent_deck (id, owner_id, guest_profile_id, name, commander, linked_deck_id, created_at, updated_at) values
  ('a0000000-0000-4000-8000-0000000000c9', 'aaaaaaaa-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000b2', 'elfball ', 'maralen', 'b0000000-0000-4000-8000-0000000000d2', 'y', 'y');
update game_seat set opponent_deck_id = 'a0000000-0000-4000-8000-0000000000c9' where seat = 1;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select lives_ok($$ select refresh_friend_decks('a0000000-0000-4000-8000-0000000000b2') $$, 'Taylor refreshes the friend''s decks');
select is((select count(*)::int from opponent_deck where lower(btrim(name)) = 'elfball'), 1, 'The extra Elfball is gone');
select is((select linked_deck_id from opponent_deck where id = 'a0000000-0000-4000-8000-0000000000c2'), 'b0000000-0000-4000-8000-0000000000d2'::uuid, 'the hand-made one is matched');
select is((select opponent_deck_id from game_seat where seat = 1), 'a0000000-0000-4000-8000-0000000000c2'::uuid, 'and the game moved to it');
select pg_temp.sign_out();

-- Matching later folds an existing copy into the shortcut being matched.
insert into deck (id, owner_id, profile_id, name, created_at, updated_at) values
  ('b0000000-0000-4000-8000-0000000000d3', 'bbbbbbbb-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', 'Zombies', 'x', 'x');
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
insert into opponent_deck (id, guest_profile_id, name, created_at, updated_at) values
  ('a0000000-0000-4000-8000-0000000000c3', 'a0000000-0000-4000-8000-0000000000b2', 'Undead tribal', 'x', 'x');
select pg_temp.sign_out();
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select lives_ok($$ select refresh_friend_decks((select id from profile where linked_account_id = 'aaaaaaaa-0000-4000-8000-000000000001')) $$, 'Olivia''s refresh runs');
select lives_ok($$ select link_opponent_deck('a0000000-0000-4000-8000-0000000000c3', 'b0000000-0000-4000-8000-0000000000d3') $$, 'Olivia matches Undead tribal to her Zombies deck');
select pg_temp.sign_out();
select is((select count(*)::int from opponent_deck where linked_deck_id = 'b0000000-0000-4000-8000-0000000000d3'), 1, 'There is one shortcut for Zombies, not two');

select * from finish();
rollback;

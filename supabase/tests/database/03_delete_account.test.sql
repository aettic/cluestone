-- Deleting an account: its own data goes, games nobody else has go, and games
-- other members still have keep the player's name and deck (as a shortcut).
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- Alex and Blair are friends with accounts. Casey plays alone.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'alex@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'blair@example.com'),
  ('cccccccc-0000-4000-8000-000000000003', 'casey@example.com');

create function pg_temp.sign_in(account uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', account, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create function pg_temp.sign_out() returns void language sql as $$
  reset role;
  select set_config('request.jwt.claims', '', true);
$$;

-- Casey: a profile, a deck and a game of their own.
select pg_temp.sign_in('cccccccc-0000-4000-8000-000000000003');
insert into profile (id, kind, account_id, display_name, created_at, updated_at) values
  ('c0000000-0000-4000-8000-000000000003', 'account', 'cccccccc-0000-4000-8000-000000000003', 'Casey', 'x', 'x');
insert into deck (id, profile_id, name, created_at, updated_at) values
  ('c0000000-0000-4000-8000-0000000000d3', 'c0000000-0000-4000-8000-000000000003', 'Edgar', 'x', 'x');
insert into game (id, played_on, seat_count, created_at, updated_at)
values ('00000000-0000-4000-8000-0000000000c1', '2026-12-15', 2, 'x', 'x');
insert into game_seat (id, game_id, seat, profile_id, color) values
  (gen_random_uuid(), '00000000-0000-4000-8000-0000000000c1', 0, 'c0000000-0000-4000-8000-000000000003', 'red');
insert into game_snapshot (id, game_id, turn, round, active_seat, life, commander_damage)
values (gen_random_uuid(), '00000000-0000-4000-8000-0000000000c1', 1, 1, 0, '[40]', '[]');
select pg_temp.sign_out();

select lives_ok($$ delete from auth.users where id = 'cccccccc-0000-4000-8000-000000000003' $$, 'Casey''s account can be deleted');
select is((select count(*)::int from game where id = '00000000-0000-4000-8000-0000000000c1'), 0, 'Casey''s game, which nobody else has, is deleted');
select is((select count(*)::int from game_seat where game_id = '00000000-0000-4000-8000-0000000000c1'), 0, 'with its seats');
select is((select count(*)::int from game_snapshot where game_id = '00000000-0000-4000-8000-0000000000c1'), 0, 'and its snapshots');
select is((select count(*)::int from profile where owner_id = 'cccccccc-0000-4000-8000-000000000003'), 0, 'Casey''s profile is deleted');
select is((select count(*)::int from deck where owner_id = 'cccccccc-0000-4000-8000-000000000003'), 0, 'Casey''s deck is deleted');

-- Alex: their own profile and deck, and a guest profile for Blair.
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
insert into profile (id, kind, account_id, display_name, created_at, updated_at) values
  ('a0000000-0000-4000-8000-000000000001', 'account', 'aaaaaaaa-0000-4000-8000-000000000001', 'Alex', 'x', 'x');
insert into profile (id, kind, display_name, created_at, updated_at) values
  ('a0000000-0000-4000-8000-0000000000b2', 'guest', 'Blair', 'x', 'x');
insert into deck (id, profile_id, name, created_at, updated_at) values
  ('a0000000-0000-4000-8000-0000000000d1', 'a0000000-0000-4000-8000-000000000001', 'Atraxa', 'x', 'x');
insert into deck_revision (id, deck_id, number, created_at) values
  ('a0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000d1', 1, 'x');
select pg_temp.sign_out();

-- Blair: their own profile and deck (with a commander), a guest profile for Alex and
-- one for Dana (who has no account), with a shortcut for Dana's deck.
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
insert into profile (id, kind, account_id, display_name, profile_icon, created_at, updated_at) values
  ('b0000000-0000-4000-8000-000000000002', 'account', 'bbbbbbbb-0000-4000-8000-000000000002', 'Blair', 'dragon', 'x', 'x');
insert into profile (id, kind, display_name, created_at, updated_at) values
  ('b0000000-0000-4000-8000-0000000000a1', 'guest', 'Alex', 'x', 'x'),
  ('b0000000-0000-4000-8000-0000000000d4', 'guest', 'Dana', 'x', 'x');
insert into deck (id, profile_id, name, artwork, created_at, updated_at) values
  ('b0000000-0000-4000-8000-0000000000d2', 'b0000000-0000-4000-8000-000000000002', 'Krenko', 'art-krenko', 'x', 'x');
insert into deck_revision (id, deck_id, number, created_at) values
  ('b0000000-0000-4000-8000-0000000000e2', 'b0000000-0000-4000-8000-0000000000d2', 1, 'x');
insert into deck_entry (id, revision_id, printing_id, quantity, commander) values
  (gen_random_uuid(), 'b0000000-0000-4000-8000-0000000000e2', 'printing-krenko', 1, true),
  (gen_random_uuid(), 'b0000000-0000-4000-8000-0000000000e2', 'printing-goblin', 1, false);
insert into opponent_deck (id, guest_profile_id, name, artwork, created_at, updated_at) values
  ('b0000000-0000-4000-8000-0000000000c4', 'b0000000-0000-4000-8000-0000000000d4', 'Edgar', 'art-edgar', 'x', 'x');
select pg_temp.sign_out();

-- Both accept each other's invites (the server does this in step 6e).
update profile set linked_account_id = 'bbbbbbbb-0000-4000-8000-000000000002' where id = 'a0000000-0000-4000-8000-0000000000b2';
update profile set linked_account_id = 'aaaaaaaa-0000-4000-8000-000000000001' where id = 'b0000000-0000-4000-8000-0000000000a1';

-- Game 1, recorded by Alex: Alex with Atraxa, and Blair (Alex's guest) with Blair's real deck.
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
insert into game (id, played_on, seat_count, created_at, updated_at)
values ('00000000-0000-4000-8000-000000000001', '2026-12-15', 2, 'x', 'x');
insert into game_seat (id, game_id, seat, profile_id, deck_revision_id, color) values
  ('00000000-0000-4000-8000-0000000001a0', '00000000-0000-4000-8000-000000000001', 0, 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000e1', 'red'),
  ('00000000-0000-4000-8000-0000000001a1', '00000000-0000-4000-8000-000000000001', 1, 'a0000000-0000-4000-8000-0000000000b2', 'b0000000-0000-4000-8000-0000000000e2', 'blue');
select pg_temp.sign_out();

-- Game 2, recorded by Blair: Blair with Krenko, Alex (Blair's guest) and Dana with her shortcut.
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
insert into game (id, played_on, seat_count, created_at, updated_at)
values ('00000000-0000-4000-8000-000000000002', '2026-12-15', 3, 'x', 'x');
insert into game_seat (id, game_id, seat, profile_id, deck_revision_id, opponent_deck_id, color, journal) values
  ('00000000-0000-4000-8000-0000000002a0', '00000000-0000-4000-8000-000000000002', 0, 'b0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-0000000000e2', null, 'red', 'Blair''s notes'),
  ('00000000-0000-4000-8000-0000000002a1', '00000000-0000-4000-8000-000000000002', 1, 'b0000000-0000-4000-8000-0000000000a1', null, null, 'blue', null),
  ('00000000-0000-4000-8000-0000000002a2', '00000000-0000-4000-8000-000000000002', 2, 'b0000000-0000-4000-8000-0000000000d4', null, 'b0000000-0000-4000-8000-0000000000c4', 'green', null);
select pg_temp.sign_out();

select is(
  (select count(*)::int from game_member where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 2,
  'Alex is a member of both games'
);

-- Blair deletes their account.
select lives_ok($$ delete from auth.users where id = 'bbbbbbbb-0000-4000-8000-000000000002' $$, 'Blair''s account can be deleted');
select is((select count(*)::int from profile where owner_id = 'bbbbbbbb-0000-4000-8000-000000000002'), 0, 'Blair''s own rows are gone');
select is((select count(*)::int from deck_entry where printing_id = 'printing-goblin'), 0, 'including Blair''s card list');
select is((select count(*)::int from game), 2, 'Both games are kept, since Alex still has them');

-- Game 1: Alex's guest seat for Blair keeps the deck as a shortcut of Alex's.
select is(
  (select row(o.name, o.commander, o.artwork, o.owner_id, o.guest_profile_id)::text
   from game_seat s join opponent_deck o on o.id = s.opponent_deck_id where s.id = '00000000-0000-4000-8000-0000000001a1'),
  row('Krenko', 'printing-krenko', 'art-krenko', 'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'a0000000-0000-4000-8000-0000000000b2'::uuid)::text,
  'In Alex''s game, Blair''s deck becomes Alex''s shortcut with its name, commander and art'
);
select is((select deck_revision_id from game_seat where id = '00000000-0000-4000-8000-0000000001a1'), null, 'and no longer points at the deleted list');
select is((select deck_revision_id from game_seat where id = '00000000-0000-4000-8000-0000000001a0'), 'a0000000-0000-4000-8000-0000000000e1'::uuid, 'Alex''s own seat is unchanged');

-- Game 2: Alex now looks after it.
select is((select created_by from game where id = '00000000-0000-4000-8000-000000000002'), 'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'Blair''s game is handed to Alex');
select is(
  (select row(p.display_name, p.profile_icon, p.kind, p.owner_id)::text
   from game_seat s join profile p on p.id = s.profile_id where s.id = '00000000-0000-4000-8000-0000000002a0'),
  row('Blair', 'dragon', 'guest', 'aaaaaaaa-0000-4000-8000-000000000001'::uuid)::text,
  'Blair''s seat keeps their name and icon, as a guest of Alex'
);
select is(
  (select o.name from game_seat s join opponent_deck o on o.id = s.opponent_deck_id where s.id = '00000000-0000-4000-8000-0000000002a0'),
  'Krenko', 'and their deck, as a shortcut'
);
select is((select journal from game_seat where id = '00000000-0000-4000-8000-0000000002a0'), 'Blair''s notes', 'The seat''s journal is kept');
select is((select profile_id from game_seat where id = '00000000-0000-4000-8000-0000000002a1'), 'a0000000-0000-4000-8000-000000000001'::uuid, 'Blair''s guest seat for Alex goes back to Alex''s own profile');
select is(
  (select row(p.display_name, p.owner_id, o.name, o.artwork, o.owner_id)::text
   from game_seat s join profile p on p.id = s.profile_id join opponent_deck o on o.id = s.opponent_deck_id
   where s.id = '00000000-0000-4000-8000-0000000002a2'),
  row('Dana', 'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'Edgar', 'art-edgar', 'aaaaaaaa-0000-4000-8000-000000000001'::uuid)::text,
  'Dana and her deck shortcut are copied to Alex'
);
select is(
  (select count(*)::int from opponent_deck where owner_id = 'aaaaaaaa-0000-4000-8000-000000000001' and name = 'Krenko'), 2,
  'One Krenko shortcut per guest it belongs to'
);
select is((select count(*)::int from private.account_handover), 0, 'The deletion''s working notes are cleared');

-- Alex sees everything as their own.
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select is((select count(*)::int from game_seat), 5, 'Alex sees all five seats');
select set_eq('select display_name from profile', array['Alex', 'Blair', 'Blair', 'Dana'], 'Alex''s players: self, their old guest Blair, the new guest Blair and Dana');
select pg_temp.sign_out();

select * from finish();
rollback;

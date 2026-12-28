-- Shared games: members see and edit a game; journals belong to their player;
-- "remove from my history" only removes it for you.
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

-- Alex records games. Blair is Alex's friend and has an account. Casey is a
-- stranger with an account. Dana is a friend without an account (a guest).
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

-- Alex's data: their own profile, deck and revision, and guest profiles for Blair and Dana.
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
insert into profile (id, kind, account_id, display_name, created_at, updated_at) values
  ('a0000000-0000-4000-8000-000000000001', 'account', 'aaaaaaaa-0000-4000-8000-000000000001', 'Alex', 'x', 'x');
insert into profile (id, kind, display_name, created_at, updated_at) values
  ('a0000000-0000-4000-8000-0000000000b2', 'guest', 'Blair', 'x', 'x'),
  ('a0000000-0000-4000-8000-0000000000d4', 'guest', 'Dana', 'x', 'x');
insert into deck (id, profile_id, name, created_at, updated_at) values
  ('a0000000-0000-4000-8000-0000000000d1', 'a0000000-0000-4000-8000-000000000001', 'Atraxa', 'x', 'x');
insert into deck_revision (id, deck_id, number, created_at) values
  ('a0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000d1', 1, 'x');
insert into opponent_deck (id, guest_profile_id, name, created_at, updated_at) values
  ('a0000000-0000-4000-8000-0000000000c2', 'a0000000-0000-4000-8000-0000000000b2', 'Blair: Krenko', 'x', 'x');
select pg_temp.sign_out();

-- Blair accepts Alex's invite (the server does this in step 6e).
update profile set linked_account_id = 'bbbbbbbb-0000-4000-8000-000000000002' where id = 'a0000000-0000-4000-8000-0000000000b2';

-- Blair's own profile and deck.
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
insert into profile (id, kind, account_id, display_name, created_at, updated_at) values
  ('b0000000-0000-4000-8000-000000000002', 'account', 'bbbbbbbb-0000-4000-8000-000000000002', 'Blair', 'x', 'x');
insert into deck (id, profile_id, name, created_at, updated_at) values
  ('b0000000-0000-4000-8000-0000000000d2', 'b0000000-0000-4000-8000-000000000002', 'Krenko', 'x', 'x');
insert into deck_revision (id, deck_id, number, created_at) values
  ('b0000000-0000-4000-8000-0000000000e2', 'b0000000-0000-4000-8000-0000000000d2', 1, 'x');
select pg_temp.sign_out();

-- Alex records a game with Blair and Dana.
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select lives_ok($$
  insert into game (id, played_on, status, winner_seat, seat_count, created_at, updated_at)
  values ('00000000-0000-4000-8000-000000000001', '2026-12-13', 'completed', 0, 3, 'x', 'x');
  insert into game_seat (id, game_id, seat, profile_id, deck_revision_id, color, journal) values
    ('00000000-0000-4000-8000-0000000000a0', '00000000-0000-4000-8000-000000000001', 0, 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000e1', 'red', 'Alex''s notes');
  insert into game_seat (id, game_id, seat, profile_id, opponent_deck_id, color) values
    ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000001', 1, 'a0000000-0000-4000-8000-0000000000b2', 'a0000000-0000-4000-8000-0000000000c2', 'blue');
  insert into game_seat (id, game_id, seat, profile_id, color, journal) values
    ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-000000000001', 2, 'a0000000-0000-4000-8000-0000000000d4', 'green', 'Dana''s notes, typed by Alex');
  insert into game_snapshot (id, game_id, turn, round, active_seat, life, commander_damage)
  values (gen_random_uuid(), '00000000-0000-4000-8000-000000000001', 1, 1, 0, '[40,40,40]', '[]');
$$, 'Alex records a game with seats and a snapshot');
select is((select created_by from game), 'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'The game is recorded as Alex''s');
select is((select count(*)::int from game_snapshot), 1, 'Alex sees the snapshot');

select pg_temp.sign_out();
select is(
  (select array_agg(user_id order by user_id) from game_member where game_id = '00000000-0000-4000-8000-000000000001'),
  array['aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002']::uuid[],
  'Alex and Blair (linked) are members; Dana (a guest) is not an account'
);

-- Blair sees the shared game, with Alex's name and Blair's friend's-deck shortcut.
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from game), 1, 'Blair sees the shared game');
select is((select count(*)::int from game_seat), 3, 'Blair sees all three seats');
select is((select count(*)::int from game_snapshot), 1, 'Blair sees the snapshot');
select set_eq('select display_name from profile', array['Alex', 'Blair', 'Dana'], 'Blair sees the players at the table (and their own profile)');
select is((select count(*)::int from opponent_deck), 1, 'Blair sees the friend''s-deck shortcut used at the game');
select is((select count(*)::int from deck), 1, 'Blair sees only their own deck, not Alex''s');
select is((select count(*)::int from deck_revision), 1, 'Blair sees only their own revision');

-- A game someone else recorded waits for Blair's approval: Blair can read it but not change it yet.
select is((select status from game_member where user_id = 'bbbbbbbb-0000-4000-8000-000000000002'), 'pending', 'Blair''s copy waits for approval');
update game set winner_seat = 2;
select is((select winner_seat from game), 0, 'Blair cannot change a game while it is pending');
select lives_ok($$ select respond_to_game('00000000-0000-4000-8000-000000000001', true) $$, 'Blair approves the game');
select is((select status from game_member where user_id = 'bbbbbbbb-0000-4000-8000-000000000002'), 'approved', 'Blair''s copy is approved');
select lives_ok($$ update game set winner_seat = 1 where id = '00000000-0000-4000-8000-000000000001' $$, 'Blair can change the result');
select is((select winner_seat from game), 1, 'The result changed');
select lives_ok($$ update game_seat set journal = 'Blair''s notes' where seat = 1 $$, 'Blair can write their own seat''s journal');
select lives_ok($$ update game_seat set deck_revision_id = 'b0000000-0000-4000-8000-0000000000e2', opponent_deck_id = null where seat = 1 $$, 'Blair can point their seat at their real deck');
select throws_ok($$ update game_seat set journal = 'Rewritten' where seat = 0 $$, '42501', null, 'Blair cannot change Alex''s journal');
select throws_ok($$ update game_seat set journal = 'Rewritten' where seat = 2 $$, '42501', null, 'Blair cannot change a guest''s journal (only the recorder can)');
select throws_ok($$ update game_seat set deck_revision_id = 'a0000000-0000-4000-8000-0000000000e1' where seat = 2 $$, '42501', null, 'Blair cannot seat a guest with someone else''s deck');
update game set created_by = 'bbbbbbbb-0000-4000-8000-000000000002';
select is((select created_by from game), 'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'The game''s recorder cannot be changed');
select throws_ok($$ insert into game_member (game_id, user_id) values ('00000000-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000003') $$, '42501', null, 'Nobody adds members by hand');
select pg_temp.sign_out();

-- Blair changed the result, so Alex has to approve again. Alex can still write the guest seat's journal; Casey sees nothing.
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select is((select status from game_member where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 'pending', 'Blair''s change sent the game back to Alex for review');
select lives_ok($$ select respond_to_game('00000000-0000-4000-8000-000000000001', true) $$, 'Alex approves it again');
select lives_ok($$ update game_seat set journal = 'Dana''s notes, fixed' where seat = 2 $$, 'Alex can write the guest seat''s journal');
select pg_temp.sign_out();

select pg_temp.sign_in('cccccccc-0000-4000-8000-000000000003');
select is((select count(*)::int from game), 0, 'Casey sees no games');
select is((select count(*)::int from game_seat), 0, 'Casey sees no seats');
select is((select count(*)::int from profile), 0, 'Casey sees no profiles');
update game set winner_seat = 2;
delete from game;
select throws_ok($$
  insert into game_seat (id, game_id, seat, profile_id, color) values
    (gen_random_uuid(), '00000000-0000-4000-8000-000000000001', 3, 'a0000000-0000-4000-8000-000000000001', 'purple')
$$, '42501', null, 'Casey cannot add a seat to the game');
select pg_temp.sign_out();

-- Blair removes the game from their history: Alex still has it.
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
delete from game where id = '00000000-0000-4000-8000-000000000001';
select is((select count(*)::int from game), 0, 'After removing it, Blair no longer sees the game');
select pg_temp.sign_out();
select is((select winner_seat from game), 1, 'The game still exists, unchanged by Casey');

-- Alex removes it too: nobody is left, so it is deleted for good.
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
delete from game where id = '00000000-0000-4000-8000-000000000001';
select pg_temp.sign_out();
select is((select count(*)::int from game), 0, 'Once the last member removes it, the game is deleted');
select is((select count(*)::int from game_seat), 0, 'Its seats go with it');

select * from finish();
rollback;

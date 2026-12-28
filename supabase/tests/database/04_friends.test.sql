-- Friends who are accounts: invites, two-way friendship, matching decks, and approval of
-- games someone else recorded.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'taylor@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'olivia@example.com'),
  ('cccccccc-0000-4000-8000-000000000003', 'casey@example.com');

create function pg_temp.sign_in(account uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', account, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create function pg_temp.sign_out() returns void language sql as $$
  reset role;
  select set_config('request.jwt.claims', '', true);
$$;

-- Taylor: own profile, a deck with a commander, a friend entry for Olivia with a shortcut, two games with her.
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
insert into profile (id, kind, account_id, display_name, created_at, updated_at) values
  ('a0000000-0000-4000-8000-000000000001', 'account', 'aaaaaaaa-0000-4000-8000-000000000001', 'Taylor', 'x', 'x');
insert into profile (id, kind, display_name, created_at, updated_at) values
  ('a0000000-0000-4000-8000-0000000000b2', 'guest', 'Olivia', 'x', 'x'),
  ('a0000000-0000-4000-8000-0000000000d4', 'guest', 'Dana', 'x', 'x');
insert into deck (id, profile_id, name, artwork, bracket_level, created_at, updated_at) values
  ('a0000000-0000-4000-8000-0000000000d1', 'a0000000-0000-4000-8000-000000000001', 'Atraxa', 'art-1', 3, 'x', 'x'),
  ('a0000000-0000-4000-8000-0000000000d9', 'a0000000-0000-4000-8000-000000000001', 'Old deck', null, null, 'x', 'x');
update deck set status = 'archived' where id = 'a0000000-0000-4000-8000-0000000000d9';
insert into deck_revision (id, deck_id, number, created_at) values
  ('a0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000d1', 1, 'x');
insert into deck_entry (id, revision_id, printing_id, quantity, commander) values
  ('a0000000-0000-4000-8000-0000000000f1', 'a0000000-0000-4000-8000-0000000000e1', 'atraxa-printing', 1, true);
insert into opponent_deck (id, guest_profile_id, name, commander, created_at, updated_at) values
  ('a0000000-0000-4000-8000-0000000000c2', 'a0000000-0000-4000-8000-0000000000b2', 'Olivia: Krenko', 'krenko-printing', 'x', 'x');
insert into game (id, played_on, status, winner_seat, seat_count, created_at, updated_at) values
  ('00000000-0000-4000-8000-000000000001', '2026-12-13', 'completed', 1, 2, 'x', 'x'),
  ('00000000-0000-4000-8000-000000000002', '2026-12-14', 'completed', 0, 2, 'x', 'x');
insert into game_seat (id, game_id, seat, profile_id, deck_revision_id, color) values
  ('00000000-0000-4000-8000-0000000000a0', '00000000-0000-4000-8000-000000000001', 0, 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000e1', 'red'),
  ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-000000000002', 0, 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000e1', 'red');
insert into game_seat (id, game_id, seat, profile_id, opponent_deck_id, color) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000001', 1, 'a0000000-0000-4000-8000-0000000000b2', 'a0000000-0000-4000-8000-0000000000c2', 'blue'),
  ('00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-000000000002', 1, 'a0000000-0000-4000-8000-0000000000b2', 'a0000000-0000-4000-8000-0000000000c2', 'blue');

-- Invites -----------------------------------------------------------------------------------
create temp table token as select create_invite('a0000000-0000-4000-8000-0000000000b2') as value;
grant all on token to public;
select is((select length(value) from token), 64, 'Taylor gets an invite link secret');
-- Asking for another link doesn't cancel the first (it may already have been sent).
create temp table token2 as select create_invite('a0000000-0000-4000-8000-0000000000b2') as value;
grant all on token2 to public;
select is((select count(*)::int from invite), 2, 'A second link keeps the first');
select throws_ok($$ select create_invite('a0000000-0000-4000-8000-000000000001') $$, 'P0001', null, 'Only a friend entry can be invited, not Taylor''s own profile');
select is((select count(*)::int from information_schema.table_privileges where table_name = 'invite' and grantee = 'authenticated'), 0, 'Nobody signed in can read the invite table directly');
select pg_temp.sign_out();
select is((select count(*)::int from invite), 2, 'Both invites are waiting');
select is((select count(*)::int from invite where token_hash = (select value from token)), 0, 'Only a hash of the secret is stored');

-- Olivia can't create an invite for Taylor's friend.
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select throws_ok($$ select create_invite('a0000000-0000-4000-8000-0000000000b2') $$, 'P0001', null, 'Olivia can''t invite on Taylor''s behalf');
select pg_temp.sign_out();

-- Anyone with the link sees who invited them, signed out too.
set local role anon;
select is((select status from preview_invite((select value from token))), 'ok', 'The link previews as valid');
select is((select inviter_name from preview_invite((select value from token))), 'Taylor', 'It names the inviter');
select is((select games from preview_invite((select value from token))), 2, 'It counts the games waiting');
select is((select status from preview_invite('nonsense')), 'unknown', 'A made-up link is unknown');
select throws_ok($$ select accept_invite('nonsense') $$, '42501', null, 'Signed out, nobody can accept');
reset role;

-- Taylor can't accept their own link; a made-up one fails.
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select throws_ok(format('select accept_invite(%L)', (select value from token)), 'P0001', 'invite_own', 'Taylor can''t accept their own invite');
select pg_temp.sign_out();

-- Olivia accepts.
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select throws_ok($$ select accept_invite('nonsense') $$, 'P0001', 'invite_unknown', 'A made-up link is refused');
select lives_ok(format('select accept_invite(%L)', (select value from token)), 'Olivia accepts');
select is((select count(*)::int from profile where linked_account_id = 'aaaaaaaa-0000-4000-8000-000000000001' and owner_id = 'bbbbbbbb-0000-4000-8000-000000000002'),
  1, 'Taylor is now a friend in Olivia''s account');
select is((select display_name from profile where linked_account_id = 'aaaaaaaa-0000-4000-8000-000000000001' and owner_id = 'bbbbbbbb-0000-4000-8000-000000000002'),
  'Taylor', 'The friend entry carries Taylor''s name');
select is((select count(*)::int from opponent_deck where owner_id = 'bbbbbbbb-0000-4000-8000-000000000002'), 1,
  'Taylor''s decks are shortcuts in Olivia''s account (the archived one is left out)');
select is((select linked_deck_id from opponent_deck where owner_id = 'bbbbbbbb-0000-4000-8000-000000000002'),
  'a0000000-0000-4000-8000-0000000000d1'::uuid, 'The shortcut names Taylor''s real deck');
select is((select commander from opponent_deck where owner_id = 'bbbbbbbb-0000-4000-8000-000000000002'), 'atraxa-printing', 'with its commander');
select is((select count(*)::int from deck), 0, 'Olivia still sees none of Taylor''s card lists');
select throws_ok(format('select accept_invite(%L)', (select value from token)), 'P0001', 'invite_used', 'An invite works once');
select throws_ok(format('select accept_invite(%L)', (select value from token2)), 'P0001', 'invite_used', 'and the other link for the same friend is used too');
select pg_temp.sign_out();
set local role anon;
select is((select status from preview_invite((select value from token2))), 'used', 'The other link previews as used');
reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
-- Taylor's games with Olivia wait for her approval.
select is((select count(*)::int from game), 2, 'Both of Taylor''s games with Olivia reach her');
select is((select count(distinct status)::int from game_member where user_id = 'bbbbbbbb-0000-4000-8000-000000000002'), 1, 'They share one status');
select is((select status from game_member where game_id = '00000000-0000-4000-8000-000000000001' and user_id = 'bbbbbbbb-0000-4000-8000-000000000002'),
  'pending', 'and it is pending');
update game set winner_seat = 1 where id = '00000000-0000-4000-8000-000000000002';
select is((select winner_seat from game where id = '00000000-0000-4000-8000-000000000002'), 0, 'A pending game can''t be changed by Olivia');

-- She creates her own deck and matches Taylor's shortcut for her to it.
insert into profile (id, kind, account_id, display_name, created_at, updated_at) values
  ('b0000000-0000-4000-8000-000000000002', 'account', 'bbbbbbbb-0000-4000-8000-000000000002', 'Olivia', 'x', 'x');
insert into deck (id, profile_id, name, created_at, updated_at) values
  ('b0000000-0000-4000-8000-0000000000d2', 'b0000000-0000-4000-8000-000000000002', 'Krenko', 'x', 'x');
select lives_ok($$ select link_opponent_deck('a0000000-0000-4000-8000-0000000000c2', 'b0000000-0000-4000-8000-0000000000d2') $$, 'Olivia matches the shortcut to her deck');
select throws_ok($$ select link_opponent_deck('a0000000-0000-4000-8000-0000000000c2', 'a0000000-0000-4000-8000-0000000000d1') $$, '42501', null, 'but not to someone else''s deck');
-- She approves one game, then the rest.
select lives_ok($$ select respond_to_game('00000000-0000-4000-8000-000000000001', true) $$, 'Olivia approves one game');
select is((select approve_all_games()), 1, 'Approve all takes the rest');
select pg_temp.sign_out();

-- Taylor sees the match, and can't forge one.
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select is((select linked_deck_id from opponent_deck where id = 'a0000000-0000-4000-8000-0000000000c2'), 'b0000000-0000-4000-8000-0000000000d2'::uuid, 'Taylor''s shortcut is matched');
update opponent_deck set linked_deck_id = null, name = 'Olivia: Krenko!' where id = 'a0000000-0000-4000-8000-0000000000c2';
select is((select linked_deck_id from opponent_deck where id = 'a0000000-0000-4000-8000-0000000000c2'), 'b0000000-0000-4000-8000-0000000000d2'::uuid, 'Taylor can''t change the match');
select is((select count(*)::int from game_member where status = 'approved' and user_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 2, 'Taylor''s own games stay approved');
select pg_temp.sign_out();

-- Declining leaves the game intact for the person who recorded it.
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
update game set winner_seat = 0 where id = '00000000-0000-4000-8000-000000000001';
select pg_temp.sign_out();
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select is((select status from game_member where game_id = '00000000-0000-4000-8000-000000000001' and user_id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  'pending', 'Olivia changing the result sends Taylor''s copy back for review');
select pg_temp.sign_out();
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select lives_ok($$ select respond_to_game('00000000-0000-4000-8000-000000000002', false) $$, 'Olivia declines the other game');
select is((select count(*)::int from game), 1, 'It is gone from Olivia''s account');
select pg_temp.sign_out();
select is((select count(*)::int from game where id = '00000000-0000-4000-8000-000000000002' and winner_seat = 0), 1, 'but Taylor''s copy is untouched');

select * from finish();
rollback;

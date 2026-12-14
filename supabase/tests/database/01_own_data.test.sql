-- Your own data: only your account can read or change it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

-- Two accounts, Alex and Blair.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'alex@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'blair@example.com');

create function pg_temp.sign_in(account uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', account, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create function pg_temp.sign_out() returns void language sql as $$
  reset role;
  select set_config('request.jwt.claims', '', true);
$$;

-- Alex saves a profile, a deck, a revision, a card and a setting.
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select lives_ok($$
  insert into profile (id, kind, account_id, display_name, created_at, updated_at)
  values ('a0000000-0000-4000-8000-000000000001', 'account', 'aaaaaaaa-0000-4000-8000-000000000001', 'Alex', '2026-12-14T10:00:00.000Z', '2026-12-14T10:00:00.000Z');
  insert into deck (id, profile_id, name, tags, created_at, updated_at)
  values ('a0000000-0000-4000-8000-0000000000d1', 'a0000000-0000-4000-8000-000000000001', 'Atraxa', '["superfriends"]', '2026-12-14T10:00:00.000Z', '2026-12-14T10:00:00.000Z');
  insert into deck_revision (id, deck_id, number, created_at)
  values ('a0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000d1', 1, '2026-12-14T10:00:00.000Z');
  insert into deck_entry (id, revision_id, printing_id, quantity, commander)
  values ('a0000000-0000-4000-8000-0000000000f1', 'a0000000-0000-4000-8000-0000000000e1', 'some-scryfall-id', 1, true);
  insert into app_setting (id, key, value) values ('a0000000-0000-4000-8000-0000000000a1', 'showArchived', 'true');
$$, 'Alex can save their own profile, deck, revision, card and setting');

select is((select owner_id from deck where id = 'a0000000-0000-4000-8000-0000000000d1'),
  'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'owner_id is filled in with the signed-in account');
select is((select count(*)::int from deck), 1, 'Alex sees their deck');

select throws_ok($$
  insert into deck (id, owner_id, profile_id, name, created_at, updated_at)
  values (gen_random_uuid(), 'bbbbbbbb-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Sneaky', 'x', 'x')
$$, '42501', null, 'Alex cannot save a row as Blair''s');

select throws_ok($$
  insert into profile (id, kind, account_id, display_name, created_at, updated_at)
  values (gen_random_uuid(), 'account', 'bbbbbbbb-0000-4000-8000-000000000002', 'Not Blair', 'x', 'x')
$$, '23514', null, 'Alex cannot claim to be Blair''s account profile');

select throws_ok($$
  insert into profile (id, kind, display_name, created_at, updated_at)
  values (gen_random_uuid(), 'self', 'Me', 'x', 'x')
$$, '23514', null, 'Device-only "self" profiles are turned into account profiles before they reach the server');

select throws_ok($$
  insert into deck (id, profile_id, name, tags, created_at, updated_at)
  values (gen_random_uuid(), 'a0000000-0000-4000-8000-000000000001', 'Broken', 'not json', 'x', 'x')
$$, '23514', null, 'JSON columns must hold JSON');

-- Blair, signed in, sees and changes none of it.
select pg_temp.sign_out();
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from profile), 0, 'Blair sees none of Alex''s profiles');
select is((select count(*)::int from deck), 0, 'Blair sees none of Alex''s decks');
select is((select count(*)::int from deck_entry), 0, 'Blair sees none of Alex''s cards');
select is((select count(*)::int from app_setting), 0, 'Blair sees none of Alex''s settings');

update deck set name = 'Mine now' where id = 'a0000000-0000-4000-8000-0000000000d1';
delete from deck_entry where id = 'a0000000-0000-4000-8000-0000000000f1';

-- Blair makes their own profile, then tries to hang a card on Alex's revision.
insert into profile (id, kind, account_id, display_name, created_at, updated_at)
values ('b0000000-0000-4000-8000-000000000002', 'account', 'bbbbbbbb-0000-4000-8000-000000000002', 'Blair', 'x', 'x');
select throws_ok($$
  insert into deck_entry (id, revision_id, printing_id, quantity) values (gen_random_uuid(), 'a0000000-0000-4000-8000-0000000000e1', 'x', 1);
  set constraints all immediate;
$$, '23503', null, 'Blair cannot add a card to Alex''s deck, even as their own row');

select throws_ok($$
  insert into profile (id, kind, account_id, display_name, created_at, updated_at)
  values (gen_random_uuid(), 'account', 'bbbbbbbb-0000-4000-8000-000000000002', 'Second Blair', 'x', 'x')
$$, '23505', null, 'An account has only one account profile');

select throws_ok($$
  insert into profile (id, kind, display_name, linked_account_id, created_at, updated_at)
  values (gen_random_uuid(), 'guest', 'Alex?', 'aaaaaaaa-0000-4000-8000-000000000001', 'x', 'x')
$$, '42501', null, 'Blair cannot link a friend to someone''s account without an invite');

select pg_temp.sign_out();
select is((select name from deck where id = 'a0000000-0000-4000-8000-0000000000d1'), 'Atraxa', 'Blair''s update changed nothing');
select is((select count(*)::int from deck_entry), 1, 'Blair''s delete removed nothing');

-- Someone who isn't signed in gets nothing.
set local role anon;
select throws_ok('select count(*) from deck', '42501', null, 'Not signed in: no access to decks');
select throws_ok('select count(*) from game', '42501', null, 'Not signed in: no access to games');
reset role;

-- Every table in the public schema has security rules switched on.
select is_empty($$
  select tablename from pg_tables where schemaname = 'public' and not rowsecurity
$$, 'Row-level security is on for every public table');

select * from finish();
rollback;

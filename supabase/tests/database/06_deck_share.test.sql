-- Share links for decks: only the owner makes and stops them; anyone with the secret reads the deck.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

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

select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
insert into profile (id, kind, account_id, display_name, created_at, updated_at) values
  ('a0000000-0000-4000-8000-000000000001', 'account', 'aaaaaaaa-0000-4000-8000-000000000001', 'Taylor', 'x', 'x');
insert into deck (id, profile_id, name, overview, primer, created_at, updated_at) values
  ('a0000000-0000-4000-8000-0000000000d1', 'a0000000-0000-4000-8000-000000000001', 'Atraxa', 'Superfriends', 'Proliferate everything.', 'x', 'x');
insert into deck_card_annotation (id, deck_id, oracle_id, statuses, added_roles, note) values
  ('a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-0000000000d1', 'oracle-1', '["keep"]', '["Combo piece"]', 'secret note'),
  ('a0000000-0000-4000-8000-0000000000a2', 'a0000000-0000-4000-8000-0000000000d1', 'oracle-2', '[]', '[]', 'only a note');
insert into app_setting (id, key, value) values
  ('a0000000-0000-4000-8000-0000000000b1', 'builtin-role:ramp', '{"label":"Mana"}'),
  ('a0000000-0000-4000-8000-0000000000b2', 'deck-roles:a0000000-0000-4000-8000-0000000000d1', '["custom:combo piece"]'),
  ('a0000000-0000-4000-8000-0000000000b3', 'deck-roles:other', '["x"]'),
  ('a0000000-0000-4000-8000-0000000000b4', 'theme', '"dark"');
insert into deck_revision (id, deck_id, number, created_at) values
  ('a0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000d1', 1, 'x'),
  ('a0000000-0000-4000-8000-0000000000e2', 'a0000000-0000-4000-8000-0000000000d1', 2, 'x');
insert into deck_entry (id, revision_id, printing_id, quantity, commander) values
  ('a0000000-0000-4000-8000-0000000000f1', 'a0000000-0000-4000-8000-0000000000e1', 'old-card', 1, false),
  ('a0000000-0000-4000-8000-0000000000f2', 'a0000000-0000-4000-8000-0000000000e2', 'atraxa-printing', 1, true);

select is(deck_share_token('a0000000-0000-4000-8000-0000000000d1'), null, 'A deck is not shared until its owner shares it');
create temp table token as select share_deck('a0000000-0000-4000-8000-0000000000d1') as value;
grant all on token to public;
select is((select length(value) from token), 64, 'Sharing gives a long secret');
select is(share_deck('a0000000-0000-4000-8000-0000000000d1'), (select value from token), 'Sharing again returns the same link');
select is(deck_share_token('a0000000-0000-4000-8000-0000000000d1'), (select value from token), 'The owner can look the link up');

select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select throws_ok($$ select share_deck('a0000000-0000-4000-8000-0000000000d1') $$, 'P0001', null, 'Someone else cannot share the deck');
select is(deck_share_token('a0000000-0000-4000-8000-0000000000d1'), null, 'Someone else cannot see the link');
select is((select count(*)::int from information_schema.table_privileges where table_name = 'deck_share' and grantee in ('anon', 'authenticated')), 0, 'Nobody reads the share table directly');

select pg_temp.sign_out();
set local role anon;
select is(get_shared_deck((select value from token))->>'name', 'Atraxa', 'Anyone with the secret reads the deck, signed out');
select is(jsonb_array_length(get_shared_deck((select value from token))->'entries'), 1, 'The page shows only the current revision');
select is(get_shared_deck((select value from token))->>'primer', 'Proliferate everything.', 'The primer is shown');
select is(jsonb_array_length(get_shared_deck((select value from token))->'annotations'), 1, 'Only cards with roles are listed, with no notes or statuses');
select is((select array_agg(k order by k) from jsonb_object_keys(get_shared_deck((select value from token))->'roleSettings') k), array['builtin-role:ramp', 'deck-roles:a0000000-0000-4000-8000-0000000000d1'], 'Only role settings are shared, for this deck only');
select is(get_shared_deck('nope'), null, 'A wrong secret shows nothing');

reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select unshare_deck('a0000000-0000-4000-8000-0000000000d1');
select pg_temp.sign_out();
select is(get_shared_deck((select value from token)), null, 'Stopping sharing ends the link');

select * from finish();
rollback;

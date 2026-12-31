-- Share a deck by link. Anyone with the link, signed in or not, sees a read-only copy of the deck's
-- current card list on the web app (cluestone.app/deck/<secret>). The page follows the deck: edits show
-- up the next time it is opened. Stopping sharing deletes the link, which stops working at once.
--
-- What the page gets: the deck's name, art, bracket, colors, overview, primer and tags, the owner's display
-- name, the current revision's cards, and the card roles (each card's added and removed roles, and the
-- owner's role settings so labels and which roles show match their deck page). It never gets card notes,
-- card statuses or game history.

create table public.deck_share (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  deck_id uuid not null unique,
  token text not null unique,
  created_at timestamptz not null default now(),
  foreign key (deck_id, owner_id) references public.deck (id, owner_id) on delete cascade
);
-- Only the functions below touch this table (it isn't synced to devices either).
alter table public.deck_share enable row level security;
revoke all on public.deck_share from anon, authenticated;
grant all on public.deck_share to service_role;

-- The link's secret for one of your decks, made the first time you ask; null while it isn't shared.
create function public.deck_share_token(deck uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.token from public.deck_share s where s.deck_id = deck and s.owner_id = (select auth.uid());
$$;

-- Starts sharing a deck (or returns the link it already has); returns the secret.
create function public.share_deck(deck uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  secret text;
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if not exists (select 1 from public.deck d where d.id = deck and d.owner_id = me) then
    raise exception 'deck_not_synced' using errcode = 'P0001';
  end if;
  secret := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.deck_share (owner_id, deck_id, token) values (me, deck, secret)
  on conflict (deck_id) do nothing;
  return (select s.token from public.deck_share s where s.deck_id = deck);
end;
$$;

-- Stops sharing: the link stops working. Sharing again makes a new link.
create function public.unshare_deck(deck uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.deck_share s where s.deck_id = deck and s.owner_id = (select auth.uid());
$$;

-- What the shared page shows. Works signed out. Null when the link isn't valid (any more).
create function public.get_shared_deck(token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', d.name,
    'owner', coalesce((select p.display_name from public.profile p where p.owner_id = d.owner_id and p.kind = 'account' limit 1), 'Someone'),
    'artwork', d.artwork,
    'bracket', d.bracket_level,
    'colorIdentity', d.color_identity::jsonb,
    'overview', d.overview,
    'primer', d.primer,
    'annotations', coalesce((
      select jsonb_agg(jsonb_build_object('oracleId', a.oracle_id, 'addedRoles', a.added_roles::jsonb, 'removedRoles', a.removed_roles::jsonb))
      from public.deck_card_annotation a
      where a.deck_id = d.id and (a.added_roles::jsonb <> '[]'::jsonb or a.removed_roles::jsonb <> '[]'::jsonb)
    ), '[]'::jsonb),
    'roleSettings', coalesce((
      select jsonb_object_agg(k.key, k.value::jsonb)
      from public.app_setting k
      where k.owner_id = d.owner_id
        and (k.key like 'builtin-role:%' or k.key in ('otag-roles', 'universal-roles') or k.key = 'deck-roles:' || d.id::text)
    ), '{}'::jsonb),
    'tags', d.tags::jsonb,
    'updatedAt', d.updated_at,
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'printingId', e.printing_id, 'quantity', e.quantity, 'finish', e.finish, 'section', e.section, 'commander', e.commander
      ) order by e.id)
      from public.deck_revision r join public.deck_entry e on e.revision_id = r.id
      where r.deck_id = d.id and r.number = (select max(number) from public.deck_revision where deck_id = d.id)
    ), '[]'::jsonb)
  )
  from public.deck_share s join public.deck d on d.id = s.deck_id
  where s.token = get_shared_deck.token;
$$;

revoke all on function public.deck_share_token(uuid), public.share_deck(uuid), public.unshare_deck(uuid), public.get_shared_deck(text)
  from public, anon, authenticated;
grant execute on function public.deck_share_token(uuid), public.share_deck(uuid), public.unshare_deck(uuid) to authenticated;
grant execute on function public.get_shared_deck(text) to anon, authenticated;

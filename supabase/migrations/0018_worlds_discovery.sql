-- Add quiet appreciation, deterministic discovery, block enforcement, and
-- creator recognition.

create table public.capsule_appreciations (
  user_id uuid not null references public.profiles (id) on delete cascade,
  capsule_id uuid not null references public.capsules_v2 (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, capsule_id)
);

create index capsule_appreciations_capsule_created_idx
  on public.capsule_appreciations (capsule_id, created_at desc);

grant select, insert, delete on public.capsule_appreciations to authenticated;
grant all on public.capsule_appreciations to service_role;

alter table public.capsule_appreciations enable row level security;

-- There is deliberately no anonymous/public enumeration or public count.
-- The actor controls their row; the Capsule owner can see recognition in the
-- private activity surface.
create policy "capsule_appreciations_select_actor_or_owner"
  on public.capsule_appreciations for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.capsules_v2 c
      where c.id = capsule_id and c.user_id = (select auth.uid())
    )
  );

create policy "capsule_appreciations_insert_own_public"
  on public.capsule_appreciations for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.capsule_v2_is_public(capsule_id)
    and not exists (
      select 1 from public.capsules_v2 c
      where c.id = capsule_id and c.user_id = (select auth.uid())
    )
  );

create policy "capsule_appreciations_delete_own"
  on public.capsule_appreciations for delete to authenticated
  using (user_id = (select auth.uid()));

-- A trigger can inspect the private reverse-direction block without exposing
-- a callable boolean oracle. All unavailable relationships produce the same
-- generic authorization error.
create or replace function public.enforce_appreciation_relationship()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  select c.user_id into v_owner from public.capsules_v2 c where c.id = new.capsule_id;
  if v_owner is null or v_owner = new.user_id or exists (
    select 1 from public.blocks b
    where (b.blocker_id = new.user_id and b.blocked_id = v_owner)
       or (b.blocker_id = v_owner and b.blocked_id = new.user_id)
  ) then
    raise exception 'Capsule unavailable' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_appreciation_relationship() from public;
create trigger enforce_appreciation_relationship
  before insert on public.capsule_appreciations
  for each row execute function public.enforce_appreciation_relationship();

-- Optional, small editorial seed. It is never a popularity signal and never
-- makes an unpublished target readable.
create table public.editorial_features (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('profile', 'capsule')),
  target_id uuid not null,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  position integer not null default 0 check (position >= 0),
  label text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);

create index editorial_features_active_idx
  on public.editorial_features (starts_at, ends_at, position, id);

create or replace function public.validate_editorial_feature_target()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.target_type = 'profile' and not exists (
    select 1 from public.profiles p where p.id = new.target_id
  ) then
    raise exception 'Editorial profile target not found' using errcode = '23503';
  elsif new.target_type = 'capsule' and not exists (
    select 1 from public.capsules_v2 c where c.id = new.target_id
  ) then
    raise exception 'Editorial Capsule target not found' using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger validate_editorial_feature_target
  before insert or update of target_type, target_id on public.editorial_features
  for each row execute function public.validate_editorial_feature_target();

grant select on public.editorial_features to anon, authenticated;
grant all on public.editorial_features to service_role;
alter table public.editorial_features enable row level security;

create policy "editorial_features_select_active_public"
  on public.editorial_features for select to anon, authenticated
  using (
    starts_at <= now()
    and (ends_at is null or ends_at > now())
    and (
      (target_type = 'profile' and exists (
        select 1 from public.profiles p where p.id = target_id and p.is_published
      ))
      or (target_type = 'capsule' and public.capsule_v2_is_public(target_id))
    )
  );

create policy "editorial_features_admin_all"
  on public.editorial_features for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Following a World is allowed only while it is public and only when neither
-- side has blocked the other. Existing follow rows remain intact for rollback.
drop policy "follows_insert_own" on public.follows;
create policy "follows_insert_own_public_world"
  on public.follows for insert to authenticated
  with check (
    follower_id = (select auth.uid())
    and follower_id <> following_id
    and exists (
      select 1 from public.profiles p
      where p.id = following_id
        and (p.is_published or public.profile_has_legacy_public_content(p.id))
    )
  );

create or replace function public.enforce_follow_relationship()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.blocks b
    where (b.blocker_id = new.follower_id and b.blocked_id = new.following_id)
       or (b.blocker_id = new.following_id and b.blocked_id = new.follower_id)
  ) then
    raise exception 'World unavailable' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_follow_relationship() from public;
create trigger enforce_follow_relationship
  before insert on public.follows
  for each row execute function public.enforce_follow_relationship();

-- One row per World with a representative latest live Capsule. No follower or
-- appreciation count participates in ranking. Cursor ordering is stable:
-- editorial position, publication time descending, World UUID.
create or replace function public.discover_worlds(
  p_strand text default 'new',
  p_limit integer default 12,
  p_cursor_rank_position integer default null,
  p_cursor_published_at timestamptz default null,
  p_cursor_world_id uuid default null
)
returns table (
  world_id uuid,
  username text,
  display_name text,
  world_title text,
  manifesto text,
  avatar_path text,
  capsule_id uuid,
  capsule_slug text,
  capsule_title text,
  theme_key text,
  cover_storage_path text,
  published_at timestamptz,
  reason text,
  rank_position integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with candidates as (
    select distinct on (p.id)
      p.id as world_id,
      p.username,
      p.display_name,
      coalesce(p.world_title, p.display_name, '@' || p.username) as world_title,
      p.manifesto,
      p.avatar_path,
      c.id as capsule_id,
      c.slug as capsule_slug,
      r.title as capsule_title,
      coalesce(ws.theme_key, r.theme_key, 'monograph') as theme_key,
      a.storage_path as cover_storage_path,
      r.published_at,
      exists (
        select 1 from public.follows f
        where f.follower_id = auth.uid() and f.following_id = p.id
      ) as is_followed,
      coalesce((
        select min(ef.position)
        from public.editorial_features ef
        where ef.starts_at <= now()
          and (ef.ends_at is null or ef.ends_at > now())
          and ((ef.target_type = 'profile' and ef.target_id = p.id)
            or (ef.target_type = 'capsule' and ef.target_id = c.id))
      ), 2147483647) as feature_position
    from public.profiles p
    join public.profile_capsules pc
      on pc.user_id = p.id and pc.is_visible
    join public.capsules_v2 c
      on c.id = pc.capsule_id
      and c.status = 'active'
      and c.current_published_revision_id is not null
    join public.capsule_revisions r
      on r.id = c.current_published_revision_id and r.state = 'published'
    left join public.world_settings ws on ws.user_id = p.id
    left join public.image_pieces ip on ip.piece_id = r.cover_piece_id
    left join public.visual_assets a on a.id = ip.asset_id and a.status = 'active'
    where p.is_published
      and p.username is not null
      and (auth.uid() is null or p.id <> auth.uid())
      and not exists (
        select 1 from public.blocks b
        where auth.uid() is not null
          and ((b.blocker_id = auth.uid() and b.blocked_id = p.id)
            or (b.blocked_id = auth.uid() and b.blocker_id = p.id))
      )
    order by p.id, r.published_at desc, c.id
  ), ranked as (
    select c.*,
      case when p_strand = 'featured' then c.feature_position else 0 end as rank_position,
      case
        when p_strand = 'featured' then 'Featured by Veyra'
        when p_strand = 'following' then 'A new opening from a World you follow'
        else 'A recently opened World'
      end as reason
    from candidates c
    where (p_strand = 'featured' and c.feature_position < 2147483647)
       or (p_strand = 'following' and c.is_followed)
       or p_strand = 'new'
  )
  select r.world_id, r.username, r.display_name, r.world_title, r.manifesto,
    r.avatar_path, r.capsule_id, r.capsule_slug, r.capsule_title,
    r.theme_key, r.cover_storage_path, r.published_at, r.reason, r.rank_position
  from ranked r
  where p_cursor_rank_position is null
    or r.rank_position > p_cursor_rank_position
    or (r.rank_position = p_cursor_rank_position and r.published_at < p_cursor_published_at)
    or (r.rank_position = p_cursor_rank_position and r.published_at = p_cursor_published_at
      and r.world_id > p_cursor_world_id)
  order by r.rank_position, r.published_at desc, r.world_id
  limit least(greatest(p_limit, 1), 30);
$$;

revoke all on function public.discover_worlds(text, integer, integer, timestamptz, uuid) from public;
grant execute on function public.discover_worlds(text, integer, integer, timestamptz, uuid)
  to anon, authenticated, service_role;

create or replace function public.search_public_worlds(p_query text, p_limit integer default 20)
returns table (
  world_id uuid,
  username text,
  display_name text,
  world_title text,
  manifesto text,
  avatar_path text
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.username, p.display_name,
    coalesce(p.world_title, p.display_name, '@' || p.username), p.manifesto, p.avatar_path
  from public.profiles p
  where p.is_published
    and p.username is not null
    and exists (
      select 1 from public.profile_capsules pc
      where pc.user_id = p.id and pc.is_visible
        and public.capsule_v2_is_public(pc.capsule_id)
    )
    and (auth.uid() is null or p.id <> auth.uid())
    and not exists (
      select 1 from public.blocks b
      where auth.uid() is not null
        and ((b.blocker_id = auth.uid() and b.blocked_id = p.id)
          or (b.blocked_id = auth.uid() and b.blocker_id = p.id))
    )
    and char_length(trim(p_query)) >= 2
    and (p.username ilike '%' || trim(p_query) || '%'
      or coalesce(p.display_name, '') ilike '%' || trim(p_query) || '%'
      or coalesce(p.world_title, '') ilike '%' || trim(p_query) || '%')
  order by
    case when lower(p.username) = lower(trim(p_query)) then 0 else 1 end,
    lower(p.username), p.id
  limit least(greatest(p_limit, 1), 30);
$$;

revoke all on function public.search_public_worlds(text, integer) from public;
grant execute on function public.search_public_worlds(text, integer) to anon, authenticated, service_role;

create or replace function public.world_recognition(p_limit integer default 20)
returns table (
  event_type text,
  actor_username text,
  capsule_id uuid,
  capsule_title text,
  occurred_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select events.event_type, events.actor_username, events.capsule_id,
    events.capsule_title, events.occurred_at
  from (
    select 'appreciation'::text as event_type,
      case when actor.is_published then actor.username end as actor_username,
      ca.capsule_id,
      r.title as capsule_title,
      ca.created_at as occurred_at,
      ca.user_id as actor_id
    from public.capsule_appreciations ca
    join public.capsules_v2 c on c.id = ca.capsule_id and c.user_id = auth.uid()
    left join public.capsule_revisions r on r.id = c.current_published_revision_id
    join public.profiles actor on actor.id = ca.user_id
    union all
    select 'follow'::text,
      case when actor.is_published then actor.username end,
      null::uuid,
      null::text,
      f.created_at,
      f.follower_id
    from public.follows f
    join public.profiles actor on actor.id = f.follower_id
    where f.following_id = auth.uid()
  ) events
  where auth.uid() is not null
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = auth.uid() and b.blocked_id = events.actor_id)
         or (b.blocked_id = auth.uid() and b.blocker_id = events.actor_id)
    )
  order by events.occurred_at desc, events.event_type, events.actor_id
  limit least(greatest(p_limit, 1), 50);
$$;

revoke all on function public.world_recognition(integer) from public;
grant execute on function public.world_recognition(integer) to authenticated, service_role;

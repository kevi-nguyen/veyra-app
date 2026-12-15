-- Add grouped World/Capsule search and atomic owner-controlled ordering.

create or replace function public.search_public_catalog(
  p_query text,
  p_limit integer default 20
)
returns table (
  result_type text,
  world_id uuid,
  username text,
  display_name text,
  world_title text,
  manifesto text,
  avatar_path text,
  capsule_id uuid,
  capsule_slug text,
  capsule_title text,
  published_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with visible_worlds as (
    select p.id, p.username, p.display_name,
      coalesce(p.world_title, p.display_name, '@' || p.username) as world_title,
      p.manifesto, p.avatar_path
    from public.profiles p
    where p.is_published
      and p.username is not null
      and (auth.uid() is null or p.id <> auth.uid())
      and not exists (
        select 1 from public.blocks b
        where auth.uid() is not null
          and ((b.blocker_id = auth.uid() and b.blocked_id = p.id)
            or (b.blocked_id = auth.uid() and b.blocker_id = p.id))
      )
  ), matches as (
    select 'world'::text as result_type, w.id as world_id, w.username,
      w.display_name, w.world_title, w.manifesto, w.avatar_path,
      null::uuid as capsule_id, null::text as capsule_slug,
      null::text as capsule_title, null::timestamptz as published_at,
      case when lower(w.username) = lower(trim(p_query)) then 0 else 1 end as match_rank
    from visible_worlds w
    where char_length(trim(p_query)) >= 2
      and exists (
        select 1 from public.profile_capsules pc
        where pc.user_id = w.id and pc.is_visible
          and public.capsule_is_public(pc.capsule_id)
      )
      and (w.username ilike '%' || trim(p_query) || '%'
        or coalesce(w.display_name, '') ilike '%' || trim(p_query) || '%'
        or w.world_title ilike '%' || trim(p_query) || '%')

    union all

    select 'capsule'::text, w.id, w.username, w.display_name, w.world_title,
      w.manifesto, w.avatar_path, c.id, c.slug, r.title, r.published_at, 2
    from visible_worlds w
    join public.profile_capsules pc
      on pc.user_id = w.id and pc.is_visible
    join public.capsules c
      on c.id = pc.capsule_id and c.status = 'active'
    join public.capsule_revisions r
      on r.id = c.current_published_revision_id and r.state = 'published'
    where char_length(trim(p_query)) >= 2
      and r.title ilike '%' || trim(p_query) || '%'
  )
  select m.result_type, m.world_id, m.username, m.display_name, m.world_title,
    m.manifesto, m.avatar_path, m.capsule_id, m.capsule_slug,
    m.capsule_title, m.published_at
  from matches m
  order by m.match_rank, lower(m.username), m.published_at desc nulls last,
    m.capsule_id nulls first
  limit least(greatest(p_limit, 1), 40);
$$;

revoke all on function public.search_public_catalog(text, integer) from public;
grant execute on function public.search_public_catalog(text, integer)
  to anon, authenticated, service_role;

create or replace function public.reorder_profile_capsules(p_capsule_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_expected integer;
  v_distinct integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select count(*) into v_expected
  from public.profile_capsules pc
  where pc.user_id = v_user_id and pc.is_visible;

  select count(distinct item.capsule_id) into v_distinct
  from unnest(coalesce(p_capsule_ids, '{}'::uuid[])) as item(capsule_id);

  if cardinality(coalesce(p_capsule_ids, '{}'::uuid[])) <> v_expected
    or v_distinct <> v_expected
    or exists (
      select 1
      from unnest(coalesce(p_capsule_ids, '{}'::uuid[])) as item(capsule_id)
      where not exists (
        select 1 from public.profile_capsules pc
        where pc.user_id = v_user_id and pc.capsule_id = item.capsule_id and pc.is_visible
      )
    )
  then
    raise exception 'Capsule order must contain every placed Capsule exactly once'
      using errcode = '22023';
  end if;

  -- Move out of the non-negative position range before assigning final values,
  -- avoiding transient collisions with the per-profile unique constraint.
  update public.profile_capsules
  set position = -position - 1
  where user_id = v_user_id;

  update public.profile_capsules pc
  set position = ordered.position
  from (
    select item.capsule_id, (item.ordinality - 1)::integer as position
    from unnest(p_capsule_ids) with ordinality as item(capsule_id, ordinality)
  ) ordered
  where pc.user_id = v_user_id and pc.capsule_id = ordered.capsule_id;

  update public.profile_capsules pc
  set position = hidden.position
  from (
    select capsule_id,
      cardinality(p_capsule_ids) + row_number() over (order by (-position - 1), capsule_id) - 1 as position
    from public.profile_capsules
    where user_id = v_user_id and not is_visible
  ) hidden
  where pc.user_id = v_user_id and pc.capsule_id = hidden.capsule_id;
end;
$$;

revoke all on function public.reorder_profile_capsules(uuid[]) from public;
grant execute on function public.reorder_profile_capsules(uuid[])
  to authenticated, service_role;

-- Initial taste-object Explore feed.
--
-- The RPC owns ranking and keyset pagination so the client never has to pull
-- an arbitrary recent window and re-rank it. It returns identifiers plus the
-- small amount of social metadata needed by feed cards; the app hydrates the
-- three object types in batched, RLS-protected reads.

create index boards_public_recent_idx on public.boards (created_at desc)
  where visibility = 'public' and status = 'active';

create or replace function public.feed_items(
  p_limit integer default 20,
  p_filter_tag_ids uuid[] default null,
  p_cursor_selected_matches integer default null,
  p_cursor_followed_matches integer default null,
  p_cursor_created_at timestamptz default null,
  p_cursor_engagement integer default null,
  p_cursor_object_type public.taste_object_type default null,
  p_cursor_object_id uuid default null
)
returns table (
  object_type public.taste_object_type,
  object_id uuid,
  creator_id uuid,
  created_at timestamptz,
  selected_matches integer,
  followed_matches integer,
  engagement integer,
  like_count integer,
  viewer_liked boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with selected_tags as (
    select uat.tag_id
    from public.user_aesthetic_tags uat
    where uat.user_id = auth.uid()
  ),
  followed_tags as (
    select tf.tag_id
    from public.tag_follows tf
    where tf.user_id = auth.uid()
  ),
  candidates as (
    select
      'capsule'::public.taste_object_type as item_type,
      c.id as item_id,
      c.user_id as item_creator_id,
      c.created_at as item_created_at,
      (select count(distinct ct.tag_id)::integer
       from public.capsule_tags ct
       where ct.capsule_id = c.id
         and ct.tag_id in (select st.tag_id from selected_tags st)) as item_selected_matches,
      (select count(distinct ct.tag_id)::integer
       from public.capsule_tags ct
       where ct.capsule_id = c.id
         and ct.tag_id in (select ft.tag_id from followed_tags ft)) as item_followed_matches,
      (select count(*)::integer
       from public.board_items bi
       where bi.object_type = 'capsule' and bi.object_id = c.id) as item_engagement,
      0::integer as item_like_count,
      false as item_viewer_liked
    from public.capsules c
    where c.visibility = 'public'
      and c.status = 'active'
      and not exists (
        select 1 from public.blocks bl
        where bl.blocker_id = auth.uid() and bl.blocked_id = c.user_id
      )
      and (
        coalesce(cardinality(p_filter_tag_ids), 0) = 0
        or exists (
          select 1 from public.capsule_tags ct
          where ct.capsule_id = c.id and ct.tag_id = any(p_filter_tag_ids)
        )
      )

    union all

    select
      'board'::public.taste_object_type,
      b.id,
      b.user_id,
      b.created_at,
      (select count(distinct bt.tag_id)::integer
       from public.board_tags bt
       where bt.board_id = b.id
         and bt.tag_id in (select st.tag_id from selected_tags st)),
      (select count(distinct bt.tag_id)::integer
       from public.board_tags bt
       where bt.board_id = b.id
         and bt.tag_id in (select ft.tag_id from followed_tags ft)),
      0::integer,
      0::integer,
      false
    from public.boards b
    where b.visibility = 'public'
      and b.status = 'active'
      and not exists (
        select 1 from public.blocks bl
        where bl.blocker_id = auth.uid() and bl.blocked_id = b.user_id
      )
      and (
        coalesce(cardinality(p_filter_tag_ids), 0) = 0
        or exists (
          select 1 from public.board_tags bt
          where bt.board_id = b.id and bt.tag_id = any(p_filter_tag_ids)
        )
      )

    union all

    select
      'post'::public.taste_object_type,
      p.id,
      p.user_id,
      p.created_at,
      (select count(distinct pt.tag_id)::integer
       from public.post_tags pt
       where pt.post_id = p.id
         and pt.tag_id in (select st.tag_id from selected_tags st)),
      (select count(distinct pt.tag_id)::integer
       from public.post_tags pt
       where pt.post_id = p.id
         and pt.tag_id in (select ft.tag_id from followed_tags ft)),
      ((select count(*) from public.board_items bi
        where bi.object_type = 'post' and bi.object_id = p.id)
       + (select count(*) from public.likes l where l.post_id = p.id))::integer,
      (select count(*)::integer from public.likes l where l.post_id = p.id),
      exists (
        select 1 from public.likes l
        where l.post_id = p.id and l.user_id = auth.uid()
      )
    from public.posts p
    where p.visibility = 'public'
      and p.status = 'active'
      and exists (
        select 1
        from public.post_assets pa
        join public.visual_assets va on va.id = pa.asset_id
        where pa.post_id = p.id and va.status = 'active'
      )
      and not exists (
        select 1 from public.blocks bl
        where bl.blocker_id = auth.uid() and bl.blocked_id = p.user_id
      )
      and (
        coalesce(cardinality(p_filter_tag_ids), 0) = 0
        or exists (
          select 1 from public.post_tags pt
          where pt.post_id = p.id and pt.tag_id = any(p_filter_tag_ids)
        )
      )
  )
  select
    c.item_type,
    c.item_id,
    c.item_creator_id,
    c.item_created_at,
    c.item_selected_matches,
    c.item_followed_matches,
    c.item_engagement,
    c.item_like_count,
    c.item_viewer_liked
  from candidates c
  where
    p_cursor_created_at is null
    or (
      c.item_selected_matches,
      c.item_followed_matches,
      c.item_created_at,
      c.item_engagement,
      c.item_type::text,
      c.item_id
    ) < (
      p_cursor_selected_matches,
      p_cursor_followed_matches,
      p_cursor_created_at,
      p_cursor_engagement,
      p_cursor_object_type::text,
      p_cursor_object_id
    )
  order by
    c.item_selected_matches desc,
    c.item_followed_matches desc,
    c.item_created_at desc,
    c.item_engagement desc,
    c.item_type::text desc,
    c.item_id desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

revoke all on function public.feed_items(
  integer, uuid[], integer, integer, timestamptz, integer,
  public.taste_object_type, uuid
) from public;

grant execute on function public.feed_items(
  integer, uuid[], integer, integer, timestamptz, integer,
  public.taste_object_type, uuid
) to authenticated, service_role;

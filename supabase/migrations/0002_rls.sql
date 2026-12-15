-- Initial row-level security policies.
--
-- Design:
--   * Public read only where visibility = 'public' AND status = 'active'
--     (CLAUDE.md hard rule). Owners always see and manage their own rows.
--     Admins (app_admins allowlist) additionally see under_review/removed
--     and private content, and manage reports/moderation status.
--   * Join tables inherit parent visibility via can_view_taste_object().
--   * visual_assets have no visibility column: an asset is publicly visible
--     when it appears in a public active capsule/post, is the cover of a
--     public active capsule/board, is a profile cover, or sits in a public
--     board OWNED BY THE ASSET'S OWNER (asset_publicly_placed()). Otherwise
--     owner-only. Publicity is thus always owner-controlled: saving an asset
--     into a *foreign* public board does not keep it public once the owner
--     removes their own public placement (no leak via someone else's board).
--   * board_items: read follows the parent board's visibility; insert
--     requires owning the board, and the validate_board_item trigger
--     enforces that the referenced object is public or the owner's own.
--   * anon has SELECT-only grants (0001), so write policies target
--     authenticated.
--   * C7: clients can only ever write verification_level = 'self_labeled'.
--     Higher levels require admin or service_role.
--   * ai_prompt is "private by default" per plan step 10. RLS is row-level
--     and cannot hide a single column, so ai_prompt lives in its own
--     owner-only table (visual_asset_ai_meta) rather than on visual_assets —
--     a public asset read can never surface it.

-- ---------------------------------------------------------------------------
-- app_admins: allowlist behind the admin role. Managed via Supabase Studio /
-- service_role only — no client writes.
-- ---------------------------------------------------------------------------

create table public.app_admins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.app_admins enable row level security;

-- Tightened default privileges in this image: explicit grants per migration
-- (see 0001). No anon access, no client DML.
grant select on public.app_admins to authenticated;
grant select, insert, update, delete on public.app_admins to service_role;

-- ---------------------------------------------------------------------------
-- Helper functions. SECURITY DEFINER so policy checks are not themselves
-- filtered by the caller's RLS (and to avoid re-entrant policy evaluation).
-- ---------------------------------------------------------------------------

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_admins a where a.user_id = auth.uid()
  );
$$;

-- An asset with no visibility of its own is public when some public active
-- surface exposes it. Single source of truth: also used by the
-- validate_board_item trigger and the storage read policy.
create function public.asset_publicly_placed(asset uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1
      from public.capsule_assets ca
      join public.capsules c on c.id = ca.capsule_id
      where ca.asset_id = asset
        and c.visibility = 'public' and c.status = 'active'
    )
    or exists (
      select 1
      from public.post_assets pa
      join public.posts p on p.id = pa.post_id
      where pa.asset_id = asset
        and p.visibility = 'public' and p.status = 'active'
    )
    -- Only a public board owned by the asset's own owner publishes it. A
    -- foreign user saving the asset into their public board must NOT keep it
    -- public — otherwise the asset would stay exposed after its owner removes
    -- every placement they control (CLAUDE.md: never expose private assets).
    or exists (
      select 1
      from public.board_items bi
      join public.boards b on b.id = bi.board_id
      join public.visual_assets va on va.id = bi.object_id
      where bi.object_type = 'visual_asset' and bi.object_id = asset
        and b.user_id = va.user_id
        and b.visibility = 'public' and b.status = 'active'
    )
    or exists (
      select 1 from public.capsules c
      where c.cover_asset_id = asset
        and c.visibility = 'public' and c.status = 'active'
    )
    or exists (
      select 1 from public.boards b
      where b.cover_asset_id = asset
        and b.visibility = 'public' and b.status = 'active'
    )
    -- Profiles are always public, so profile covers are public.
    or exists (
      select 1 from public.profile_style_settings s
      where s.cover_asset_id = asset
    );
$$;

-- "Can the current user view this taste object?" — used by join tables and
-- profile_pinned_items so they inherit parent visibility.
create function public.can_view_taste_object(
  obj_type public.taste_object_type,
  obj_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case obj_type
    when 'capsule' then exists (
      select 1 from public.capsules c
      where c.id = obj_id
        and (c.user_id = auth.uid()
             or (c.visibility = 'public' and c.status = 'active'))
    )
    when 'board' then exists (
      select 1 from public.boards b
      where b.id = obj_id
        and (b.user_id = auth.uid()
             or (b.visibility = 'public' and b.status = 'active'))
    )
    when 'post' then exists (
      select 1 from public.posts p
      where p.id = obj_id
        and (p.user_id = auth.uid()
             or (p.visibility = 'public' and p.status = 'active'))
    )
    when 'visual_asset' then exists (
      select 1 from public.visual_assets a
      where a.id = obj_id
        and (a.user_id = auth.uid()
             or (a.status = 'active' and public.asset_publicly_placed(obj_id)))
    )
  end;
$$;

grant execute on function
  public.is_admin(),
  public.asset_publicly_placed(uuid),
  public.can_view_taste_object(public.taste_object_type, uuid)
  to anon, authenticated, service_role;

-- Indexes backing asset_publicly_placed's cover lookups (membership lookups
-- are covered by indexes from 0001).
create index capsules_cover_asset_id_idx on public.capsules (cover_asset_id);
create index boards_cover_asset_id_idx on public.boards (cover_asset_id);
create index profile_style_settings_cover_asset_id_idx
  on public.profile_style_settings (cover_asset_id);

-- Align the board_items save rule with read visibility: an asset is savable
-- when it is publicly placed anywhere (asset_publicly_placed), not only via
-- capsules/posts as in 0001 — "you can save what you can see".
create or replace function public.validate_board_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  board_owner uuid;
  ok boolean := false;
begin
  select user_id into board_owner from public.boards where id = new.board_id;

  if new.object_type = 'capsule' then
    select exists (
      select 1 from public.capsules c
      where c.id = new.object_id
        and c.status = 'active'
        and (c.visibility = 'public' or c.user_id = board_owner)
    ) into ok;
  elsif new.object_type = 'post' then
    select exists (
      select 1 from public.posts p
      where p.id = new.object_id
        and p.status = 'active'
        and (p.visibility = 'public' or p.user_id = board_owner)
    ) into ok;
  elsif new.object_type = 'visual_asset' then
    select exists (
      select 1 from public.visual_assets a
      where a.id = new.object_id
        and a.status = 'active'
        and (a.user_id = board_owner or public.asset_publicly_placed(a.id))
    ) into ok;
  end if;

  if not ok then
    raise exception 'board_items: referenced % % does not exist or is not accessible',
      new.object_type, new.object_id
      using errcode = '23503';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- app_admins
-- ---------------------------------------------------------------------------

create policy "app_admins_select_admin" on public.app_admins
  for select to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- profiles: public identity surface — readable by everyone. Rows are created
-- by the auth trigger and deleted via auth.users cascade; owner edits only.
-- ---------------------------------------------------------------------------

create policy "profiles_select_all" on public.profiles
  for select to anon, authenticated
  using (true);

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (
    id = (select auth.uid())
    and (
      avatar_path is null
      or (storage.foldername(avatar_path))[1] = id::text
    )
  );

-- ---------------------------------------------------------------------------
-- aesthetic_tags: public read; managed via seed/Studio only.
-- ---------------------------------------------------------------------------

create policy "aesthetic_tags_select_all" on public.aesthetic_tags
  for select to anon, authenticated
  using (true);

-- ---------------------------------------------------------------------------
-- user_aesthetic_tags: chips render on public profiles — public read.
-- ---------------------------------------------------------------------------

create policy "user_aesthetic_tags_select_all" on public.user_aesthetic_tags
  for select to anon, authenticated
  using (true);

create policy "user_aesthetic_tags_insert_own" on public.user_aesthetic_tags
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "user_aesthetic_tags_delete_own" on public.user_aesthetic_tags
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- visual_assets
-- ---------------------------------------------------------------------------

create policy "visual_assets_select" on public.visual_assets
  for select to anon, authenticated
  using (
    (status = 'active' and public.asset_publicly_placed(id))
    or user_id = (select auth.uid())
    or public.is_admin()
  );

create policy "visual_assets_insert_own" on public.visual_assets
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    -- C7: clients only ever self-label; higher verification levels come from
    -- admin/service_role once a real verification signal exists.
    and verification_level = 'self_labeled'
  );

create policy "visual_assets_update_own" on public.visual_assets
  for update to authenticated
  using (user_id = (select auth.uid()) and status = 'active')
  with check (
    user_id = (select auth.uid())
    and verification_level = 'self_labeled'
  );

create policy "visual_assets_update_admin" on public.visual_assets
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "visual_assets_delete_own" on public.visual_assets
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- visual_asset_ai_meta: owner-only provenance (ai_prompt). Never public, even
-- when the asset itself is publicly placed — `to authenticated` with no anon
-- policy means anon's table-level SELECT grant (0001) yields no rows. Admins
-- may read for moderation of AI-generated content.
-- ---------------------------------------------------------------------------

create policy "visual_asset_ai_meta_select_own" on public.visual_asset_ai_meta
  for select to authenticated
  using (
    exists (
      select 1 from public.visual_assets a
      where a.id = asset_id and a.user_id = (select auth.uid())
    )
    or public.is_admin()
  );

create policy "visual_asset_ai_meta_insert_own" on public.visual_asset_ai_meta
  for insert to authenticated
  with check (
    exists (
      select 1 from public.visual_assets a
      where a.id = asset_id and a.user_id = (select auth.uid())
    )
  );

create policy "visual_asset_ai_meta_update_own" on public.visual_asset_ai_meta
  for update to authenticated
  using (
    exists (
      select 1 from public.visual_assets a
      where a.id = asset_id and a.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.visual_assets a
      where a.id = asset_id and a.user_id = (select auth.uid())
    )
  );

create policy "visual_asset_ai_meta_delete_own" on public.visual_asset_ai_meta
  for delete to authenticated
  using (
    exists (
      select 1 from public.visual_assets a
      where a.id = asset_id and a.user_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- capsules
-- ---------------------------------------------------------------------------

create policy "capsules_select" on public.capsules
  for select to anon, authenticated
  using (
    (visibility = 'public' and status = 'active')
    or user_id = (select auth.uid())
    or public.is_admin()
  );

create policy "capsules_insert_own" on public.capsules
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    -- Cover must be the owner's asset — otherwise setting someone's private
    -- asset as cover would make it public via asset_publicly_placed().
    and (cover_asset_id is null or exists (
      select 1 from public.visual_assets a
      where a.id = cover_asset_id and a.user_id = (select auth.uid())
    ))
  );

create policy "capsules_update_own" on public.capsules
  for update to authenticated
  -- Owners cannot touch rows once moderation set under_review/removed.
  using (user_id = (select auth.uid()) and status = 'active')
  with check (
    user_id = (select auth.uid())
    and (cover_asset_id is null or exists (
      select 1 from public.visual_assets a
      where a.id = cover_asset_id and a.user_id = (select auth.uid())
    ))
  );

create policy "capsules_update_admin" on public.capsules
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "capsules_delete_own" on public.capsules
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- capsule_assets / capsule_tags: inherit capsule visibility; owner writes.
-- Capsules are built from the owner's own assets in V0.
-- ---------------------------------------------------------------------------

create policy "capsule_assets_select" on public.capsule_assets
  for select to anon, authenticated
  using (
    public.can_view_taste_object('capsule', capsule_id)
    or public.is_admin()
  );

create policy "capsule_assets_insert_own" on public.capsule_assets
  for insert to authenticated
  with check (
    exists (
      select 1 from public.capsules c
      where c.id = capsule_id and c.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.visual_assets a
      where a.id = asset_id and a.user_id = (select auth.uid())
    )
  );

create policy "capsule_assets_update_own" on public.capsule_assets
  for update to authenticated
  using (
    exists (
      select 1 from public.capsules c
      where c.id = capsule_id and c.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.capsules c
      where c.id = capsule_id and c.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.visual_assets a
      where a.id = asset_id and a.user_id = (select auth.uid())
    )
  );

create policy "capsule_assets_delete_own" on public.capsule_assets
  for delete to authenticated
  using (
    exists (
      select 1 from public.capsules c
      where c.id = capsule_id and c.user_id = (select auth.uid())
    )
  );

create policy "capsule_tags_select" on public.capsule_tags
  for select to anon, authenticated
  using (
    public.can_view_taste_object('capsule', capsule_id)
    or public.is_admin()
  );

create policy "capsule_tags_insert_own" on public.capsule_tags
  for insert to authenticated
  with check (
    exists (
      select 1 from public.capsules c
      where c.id = capsule_id and c.user_id = (select auth.uid())
    )
  );

create policy "capsule_tags_delete_own" on public.capsule_tags
  for delete to authenticated
  using (
    exists (
      select 1 from public.capsules c
      where c.id = capsule_id and c.user_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- posts
-- ---------------------------------------------------------------------------

create policy "posts_select" on public.posts
  for select to anon, authenticated
  using (
    (visibility = 'public' and status = 'active')
    or user_id = (select auth.uid())
    or public.is_admin()
  );

create policy "posts_insert_own" on public.posts
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "posts_update_own" on public.posts
  for update to authenticated
  using (user_id = (select auth.uid()) and status = 'active')
  with check (user_id = (select auth.uid()));

create policy "posts_update_admin" on public.posts
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "posts_delete_own" on public.posts
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- post_assets / post_tags: inherit post visibility; owner writes.
-- ---------------------------------------------------------------------------

create policy "post_assets_select" on public.post_assets
  for select to anon, authenticated
  using (
    public.can_view_taste_object('post', post_id)
    or public.is_admin()
  );

create policy "post_assets_insert_own" on public.post_assets
  for insert to authenticated
  with check (
    exists (
      select 1 from public.posts p
      where p.id = post_id and p.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.visual_assets a
      where a.id = asset_id and a.user_id = (select auth.uid())
    )
  );

create policy "post_assets_update_own" on public.post_assets
  for update to authenticated
  using (
    exists (
      select 1 from public.posts p
      where p.id = post_id and p.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.posts p
      where p.id = post_id and p.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.visual_assets a
      where a.id = asset_id and a.user_id = (select auth.uid())
    )
  );

create policy "post_assets_delete_own" on public.post_assets
  for delete to authenticated
  using (
    exists (
      select 1 from public.posts p
      where p.id = post_id and p.user_id = (select auth.uid())
    )
  );

create policy "post_tags_select" on public.post_tags
  for select to anon, authenticated
  using (
    public.can_view_taste_object('post', post_id)
    or public.is_admin()
  );

create policy "post_tags_insert_own" on public.post_tags
  for insert to authenticated
  with check (
    exists (
      select 1 from public.posts p
      where p.id = post_id and p.user_id = (select auth.uid())
    )
  );

create policy "post_tags_delete_own" on public.post_tags
  for delete to authenticated
  using (
    exists (
      select 1 from public.posts p
      where p.id = post_id and p.user_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- boards
-- ---------------------------------------------------------------------------

create policy "boards_select" on public.boards
  for select to anon, authenticated
  using (
    (visibility = 'public' and status = 'active')
    or user_id = (select auth.uid())
    or public.is_admin()
  );

create policy "boards_insert_own" on public.boards
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (cover_asset_id is null or exists (
      select 1 from public.visual_assets a
      where a.id = cover_asset_id and a.user_id = (select auth.uid())
    ))
  );

create policy "boards_update_own" on public.boards
  for update to authenticated
  using (user_id = (select auth.uid()) and status = 'active')
  with check (
    user_id = (select auth.uid())
    and (cover_asset_id is null or exists (
      select 1 from public.visual_assets a
      where a.id = cover_asset_id and a.user_id = (select auth.uid())
    ))
  );

create policy "boards_update_admin" on public.boards
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "boards_delete_own" on public.boards
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- board_tags: inherit board visibility; owner writes.
-- ---------------------------------------------------------------------------

create policy "board_tags_select" on public.board_tags
  for select to anon, authenticated
  using (
    public.can_view_taste_object('board', board_id)
    or public.is_admin()
  );

create policy "board_tags_insert_own" on public.board_tags
  for insert to authenticated
  with check (
    exists (
      select 1 from public.boards b
      where b.id = board_id and b.user_id = (select auth.uid())
    )
  );

create policy "board_tags_delete_own" on public.board_tags
  for delete to authenticated
  using (
    exists (
      select 1 from public.boards b
      where b.id = board_id and b.user_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- board_items: read follows the parent board's visibility; writes require
-- owning the board. Object accessibility (public or own, existing, active)
-- is enforced by the validate_board_item trigger.
-- ---------------------------------------------------------------------------

create policy "board_items_select" on public.board_items
  for select to anon, authenticated
  using (
    public.can_view_taste_object('board', board_id)
    or public.is_admin()
  );

create policy "board_items_insert_own_board" on public.board_items
  for insert to authenticated
  with check (
    exists (
      select 1 from public.boards b
      where b.id = board_id and b.user_id = (select auth.uid())
    )
  );

create policy "board_items_update_own_board" on public.board_items
  for update to authenticated
  using (
    exists (
      select 1 from public.boards b
      where b.id = board_id and b.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.boards b
      where b.id = board_id and b.user_id = (select auth.uid())
    )
  );

create policy "board_items_delete_own_board" on public.board_items
  for delete to authenticated
  using (
    exists (
      select 1 from public.boards b
      where b.id = board_id and b.user_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- likes: visible wherever the post is visible; you can only like posts you
-- can see, and only as yourself.
-- ---------------------------------------------------------------------------

create policy "likes_select" on public.likes
  for select to anon, authenticated
  using (
    public.can_view_taste_object('post', post_id)
    or public.is_admin()
  );

create policy "likes_insert_own" on public.likes
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.can_view_taste_object('post', post_id)
  );

create policy "likes_delete_own" on public.likes
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- follows: the social graph is public; you only follow/unfollow as yourself.
-- ---------------------------------------------------------------------------

create policy "follows_select_all" on public.follows
  for select to anon, authenticated
  using (true);

create policy "follows_insert_own" on public.follows
  for insert to authenticated
  with check (follower_id = (select auth.uid()));

create policy "follows_delete_own" on public.follows
  for delete to authenticated
  using (follower_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- tag_follows: private to the user (feeds personalization signal).
-- ---------------------------------------------------------------------------

create policy "tag_follows_select_own" on public.tag_follows
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "tag_follows_insert_own" on public.tag_follows
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "tag_follows_delete_own" on public.tag_follows
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- blocks: visible only to the blocker — the blocked user must not learn
-- they are blocked.
-- ---------------------------------------------------------------------------

create policy "blocks_select_own" on public.blocks
  for select to authenticated
  using (blocker_id = (select auth.uid()));

create policy "blocks_insert_own" on public.blocks
  for insert to authenticated
  with check (blocker_id = (select auth.uid()));

create policy "blocks_delete_own" on public.blocks
  for delete to authenticated
  using (blocker_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- reports: reporters see their own reports; admins triage. No client deletes.
-- ---------------------------------------------------------------------------

create policy "reports_select_own_or_admin" on public.reports
  for select to authenticated
  using (reporter_id = (select auth.uid()) or public.is_admin());

create policy "reports_insert_own" on public.reports
  for insert to authenticated
  with check (reporter_id = (select auth.uid()));

create policy "reports_update_admin" on public.reports
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- profile_style_settings: renders on public profiles — public read. The
-- trigger creates the row; owner insert allowed as an upsert fallback.
-- ---------------------------------------------------------------------------

create policy "profile_style_settings_select_all" on public.profile_style_settings
  for select to anon, authenticated
  using (true);

create policy "profile_style_settings_insert_own" on public.profile_style_settings
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (cover_asset_id is null or exists (
      select 1 from public.visual_assets a
      where a.id = cover_asset_id and a.user_id = (select auth.uid())
    ))
  );

create policy "profile_style_settings_update_own" on public.profile_style_settings
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (cover_asset_id is null or exists (
      select 1 from public.visual_assets a
      where a.id = cover_asset_id and a.user_id = (select auth.uid())
    ))
  );

-- ---------------------------------------------------------------------------
-- profile_pinned_items: a pin is visible when its pinned object is visible
-- (a pin of a private capsule must not leak); you can only pin objects you
-- can see.
-- ---------------------------------------------------------------------------

create policy "profile_pinned_items_select" on public.profile_pinned_items
  for select to anon, authenticated
  using (
    user_id = (select auth.uid())
    or public.can_view_taste_object(item_type, item_id)
    or public.is_admin()
  );

create policy "profile_pinned_items_insert_own" on public.profile_pinned_items
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.can_view_taste_object(item_type, item_id)
  );

create policy "profile_pinned_items_update_own" on public.profile_pinned_items
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and public.can_view_taste_object(item_type, item_id)
  );

create policy "profile_pinned_items_delete_own" on public.profile_pinned_items
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- prompts: editorial content — active prompts are public; admins manage.
-- (Schema-only in V0, approval #5.)
-- ---------------------------------------------------------------------------

create policy "prompts_select_active" on public.prompts
  for select to anon, authenticated
  using (status = 'active' or public.is_admin());

create policy "prompts_insert_admin" on public.prompts
  for insert to authenticated
  with check (public.is_admin());

create policy "prompts_update_admin" on public.prompts
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "prompts_delete_admin" on public.prompts
  for delete to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- prompt_responses (schema-only in V0): public rows readable; the linked
-- object must belong to the responder (its own RLS still gates its content).
-- ---------------------------------------------------------------------------

create policy "prompt_responses_select" on public.prompt_responses
  for select to anon, authenticated
  using (
    visibility = 'public'
    or user_id = (select auth.uid())
    or public.is_admin()
  );

create policy "prompt_responses_insert_own" on public.prompt_responses
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (capsule_id is null or exists (
      select 1 from public.capsules c
      where c.id = capsule_id and c.user_id = (select auth.uid())
    ))
    and (board_id is null or exists (
      select 1 from public.boards b
      where b.id = board_id and b.user_id = (select auth.uid())
    ))
    and (post_id is null or exists (
      select 1 from public.posts p
      where p.id = post_id and p.user_id = (select auth.uid())
    ))
  );

create policy "prompt_responses_update_own" on public.prompt_responses
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (capsule_id is null or exists (
      select 1 from public.capsules c
      where c.id = capsule_id and c.user_id = (select auth.uid())
    ))
    and (board_id is null or exists (
      select 1 from public.boards b
      where b.id = board_id and b.user_id = (select auth.uid())
    ))
    and (post_id is null or exists (
      select 1 from public.posts p
      where p.id = post_id and p.user_id = (select auth.uid())
    ))
  );

create policy "prompt_responses_delete_own" on public.prompt_responses
  for delete to authenticated
  using (user_id = (select auth.uid()));

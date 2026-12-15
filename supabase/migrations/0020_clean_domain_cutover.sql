-- Replace the staged schema with the canonical World, Capsule, and Piece domain.

-- Public identity and media authorization now depend only on the new domain.
drop policy if exists "profiles_select_published_or_legacy" on public.profiles;
create policy "profiles_select_published_or_owner" on public.profiles
  for select to anon, authenticated
  using (id = (select auth.uid()) or public.is_admin() or is_published);

drop policy if exists "visual_assets_select" on public.visual_assets;
create policy "visual_assets_select" on public.visual_assets
  for select to anon, authenticated
  using (
    (status = 'active' and public.composed_asset_is_public(id))
    or user_id = (select auth.uid())
    or public.is_admin()
  );

drop policy if exists "media_select" on storage.objects;
create policy "media_select" on storage.objects
  for select to anon, authenticated
  using (
    bucket_id = 'media'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or public.is_admin()
      or exists (
        select 1 from public.profiles p
        where p.avatar_path = name
          and (storage.foldername(p.avatar_path))[1] = p.id::text
          and p.is_published
      )
      or exists (
        select 1 from public.visual_assets a
        where a.storage_path = name
          and a.status = 'active'
          and public.composed_asset_is_public(a.id)
      )
    )
  );

drop policy if exists "follows_insert_own_public_world" on public.follows;
create policy "follows_insert_own_public_world" on public.follows
  for insert to authenticated
  with check (
    follower_id = (select auth.uid())
    and follower_id <> following_id
    and exists (select 1 from public.profiles p where p.id = following_id and p.is_published)
  );

-- Retain only reports that map to canonical targets.
delete from public.reports r
where r.target_type in ('post', 'board', 'asset')
   or (
     r.target_type = 'capsule'
     and not exists (select 1 from public.capsules_v2 c where c.id = r.target_id)
   );
alter type public.report_target_type rename to report_target_type_legacy;
create type public.report_target_type as enum ('user', 'capsule', 'piece');
alter table public.reports
  alter column target_type type public.report_target_type
  using target_type::text::public.report_target_type;
drop type public.report_target_type_legacy;

-- Remove helpers and triggers for retired object types.
drop function if exists public.feed_items(integer, uuid[], integer, integer, timestamptz, integer, public.taste_object_type, uuid);
drop function if exists public.profile_has_legacy_public_content(uuid);

-- The cleanup worker no longer checks placements in the retired graph.
create or replace function public.asset_is_orphaned(p_asset uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not (
    exists (select 1 from public.image_pieces where asset_id = p_asset)
    or exists (select 1 from public.visual_assets where parent_asset_id = p_asset)
  );
$$;

drop trigger if exists validate_board_item on public.board_items;
drop function if exists public.validate_board_item();
drop trigger if exists cleanup_polymorphic_refs on public.capsules;
drop trigger if exists cleanup_polymorphic_refs on public.posts;
drop trigger if exists cleanup_polymorphic_refs on public.visual_assets;
drop trigger if exists cleanup_polymorphic_refs on public.boards;
drop function if exists public.cleanup_polymorphic_refs();

-- These lineage columns pointed only into the retired object model. Piece
-- ancestry remains available through parent_asset_id and explicit provenance.
alter table public.visual_assets
  drop column parent_post_id,
  drop column parent_capsule_id;

-- Drop leaf and join tables before their parents.
drop table public.post_assets;
drop table public.post_tags;
drop table public.board_tags;
drop table public.board_items;
drop table public.likes;
drop table public.capsule_assets;
drop table public.capsule_tags;
drop table public.tag_follows;
drop table public.user_aesthetic_tags;
drop table public.prompt_responses;
drop table public.profile_pinned_items;

drop table public.posts;
drop table public.boards;
drop table public.prompts;
drop table public.profile_style_settings;
drop table public.aesthetic_tags;
drop table public.capsules;

drop function if exists public.can_view_taste_object(public.taste_object_type, uuid);
drop function if exists public.asset_publicly_placed(uuid);
drop type public.taste_object_type;
drop type public.prompt_type;
drop type public.prompt_status;
drop type public.prompt_response_type;

-- The staged identity becomes the canonical Capsule table. Foreign keys and
-- parsed function/policy dependencies follow the rename by object identity.
alter table public.capsules_v2 rename to capsules;
alter table public.capsules rename constraint capsules_v2_slug_check to capsules_slug_check;
alter table public.capsules rename constraint capsules_v2_pkey to capsules_pkey;
alter table public.capsules rename constraint capsules_v2_user_id_slug_key to capsules_user_id_slug_key;
alter table public.capsules rename constraint capsules_v2_user_id_fkey to capsules_user_id_fkey;
alter table public.capsules rename constraint capsules_v2_current_draft_fkey to capsules_current_draft_fkey;
alter table public.capsules rename constraint capsules_v2_current_published_fkey to capsules_current_published_fkey;
alter index public.capsules_v2_user_id_idx rename to capsules_user_id_idx;
alter index public.capsules_v2_published_idx rename to capsules_published_idx;
alter policy "capsules_v2_select" on public.capsules rename to "capsules_select";
alter policy "capsules_v2_insert_own" on public.capsules rename to "capsules_insert_own";
alter policy "capsules_v2_update_own" on public.capsules rename to "capsules_update_own";
alter policy "capsules_v2_delete_own" on public.capsules rename to "capsules_delete_own";
alter function public.capsule_v2_is_public(uuid) rename to capsule_is_public;

-- SQL/PLpgSQL bodies retain textual relation names across a table rename.
-- Recreate every staged function that mentioned the qualified table so its
-- body is parsed against the canonical relation and no compatibility view is
-- needed.
do $$
declare
  fn record;
begin
  for fn in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and (
        pg_get_functiondef(p.oid) like '%public.capsules_v2%'
        or pg_get_functiondef(p.oid) like '%public.capsule_v2_is_public%'
      )
  loop
    execute replace(
      replace(
        replace(
          replace(
            replace(
              pg_get_functiondef(fn.oid),
              E'      and (bp.alt_text is null or char_length(trim(bp.alt_text)) = 0)\n',
              E'      and (\n        bp.alt_text is null\n        or char_length(trim(bp.alt_text)) = 0\n        or lower(trim(bp.alt_text)) = ''image in this capsule''\n      )\n'
            ),
            'public.capsules_v2',
            'public.capsules'
          ),
          'public.capsule_v2_is_public',
          'public.capsule_is_public'
        ),
        'and a.parent_post_id is null',
        ''
      ),
      'and a.parent_capsule_id is null',
      ''
    );
  end loop;
end;
$$;

-- New accounts receive only canonical identity records.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'username', ''),
    nullif(new.raw_user_meta_data ->> 'display_name', '')
  );
  insert into public.world_settings (user_id) values (new.id);
  return new;
end;
$$;

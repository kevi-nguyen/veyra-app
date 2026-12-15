-- Add stable publication, revision forking, and public media authorization.

create or replace function public.profile_has_legacy_public_content(profile uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.capsules c
    where c.user_id = profile and c.visibility = 'public' and c.status = 'active'
  ) or exists (
    select 1 from public.boards b
    where b.user_id = profile and b.visibility = 'public' and b.status = 'active'
  ) or exists (
    select 1 from public.posts p
    where p.user_id = profile and p.visibility = 'public' and p.status = 'active'
  );
$$;

grant execute on function public.profile_has_legacy_public_content(uuid)
  to anon, authenticated, service_role;

drop policy "profiles_select_all" on public.profiles;
create policy "profiles_select_published_or_legacy" on public.profiles
  for select to anon, authenticated
  using (
    id = (select auth.uid())
    or public.is_admin()
    or is_published
    or public.profile_has_legacy_public_content(id)
  );

drop policy "visual_assets_select" on public.visual_assets;
create policy "visual_assets_select" on public.visual_assets
  for select to anon, authenticated
  using (
    (
      status = 'active'
      and (public.asset_publicly_placed(id) or public.composed_asset_is_public(id))
    )
    or user_id = (select auth.uid())
    or public.is_admin()
  );

drop policy "media_select" on storage.objects;
create policy "media_select" on storage.objects
  for select to anon, authenticated
  using (
    bucket_id = 'media'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or public.is_admin()
      or exists (
        select 1
        from public.profiles p
        where p.avatar_path = name
          and (storage.foldername(p.avatar_path))[1] = p.id::text
          and (p.is_published or public.profile_has_legacy_public_content(p.id))
      )
      or exists (
        select 1 from public.visual_assets a
        where a.storage_path = name
          and a.status = 'active'
          and (public.asset_publicly_placed(a.id) or public.composed_asset_is_public(a.id))
      )
    )
  );

create or replace function public.publish_capsule(p_capsule_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_draft_id uuid;
  v_previous_id uuid;
  v_new_draft_id uuid := gen_random_uuid();
  v_revision_number integer;
  v_block_count integer;
  v_piece_count integer;
  v_now timestamptz := clock_timestamp();
  v_profile_position integer;
  v_block record;
  v_new_block_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select c.current_draft_revision_id, c.current_published_revision_id
    into v_draft_id, v_previous_id
  from public.capsules_v2 c
  where c.id = p_capsule_id and c.user_id = v_user_id and c.status = 'active'
  for update;

  if v_draft_id is null then
    raise exception 'Draft Capsule not found' using errcode = 'P0002';
  end if;

  -- Serialize profile publication/order and verify the identity is complete.
  perform 1 from public.profiles p
  where p.id = v_user_id and p.username is not null
  for update;
  if not found then
    raise exception 'Complete your identity before publishing' using errcode = '23514';
  end if;

  select count(*) into v_block_count
  from public.capsule_blocks b
  where b.revision_id = v_draft_id;

  select count(distinct bp.piece_id) into v_piece_count
  from public.capsule_block_pieces bp
  join public.capsule_blocks b on b.id = bp.block_id
  where b.revision_id = v_draft_id;

  if v_block_count < 1 or v_block_count > 14 then
    raise exception 'A public Capsule needs 1 to 14 blocks' using errcode = '23514';
  end if;
  if v_piece_count < 4 or v_piece_count > 10 then
    raise exception 'A public Capsule needs 4 to 10 unique Pieces' using errcode = '23514';
  end if;
  if not exists (
    select 1
    from public.capsule_revisions r
    join public.capsule_blocks b on b.revision_id = r.id
    join public.capsule_block_pieces bp on bp.block_id = b.id and bp.piece_id = r.cover_piece_id
    where r.id = v_draft_id and r.state = 'draft' and r.cover_piece_id is not null
  ) then
    raise exception 'Choose a placed hero before publishing' using errcode = '23514';
  end if;
  if exists (
    select 1
    from public.capsule_block_pieces bp
    join public.capsule_blocks b on b.id = bp.block_id
    join public.pieces p on p.id = bp.piece_id
    left join public.image_pieces ip on ip.piece_id = p.id
    left join public.visual_assets a on a.id = ip.asset_id
    where b.revision_id = v_draft_id
      and (p.status <> 'active' or p.kind <> 'image' or a.id is null or a.status <> 'active')
  ) then
    raise exception 'Every published Piece and asset must be active' using errcode = '23514';
  end if;
  if exists (
    select 1
    from public.capsule_block_pieces bp
    join public.capsule_blocks b on b.id = bp.block_id
    where b.revision_id = v_draft_id
      and (
        bp.alt_text is null
        or char_length(trim(bp.alt_text)) = 0
        or lower(trim(bp.alt_text)) = 'image in this capsule'
      )
  ) then
    raise exception 'Every image needs alt text before publishing' using errcode = '23514';
  end if;
  if exists (
    select 1
    from public.capsule_block_pieces bp
    join public.capsule_blocks b on b.id = bp.block_id
    join public.image_pieces ip on ip.piece_id = bp.piece_id
    join public.visual_assets a on a.id = ip.asset_id
    where b.revision_id = v_draft_id
      and a.origin_type in ('curated', 'remix')
      and a.source_url is null
      and a.source_creator_name is null
      and a.source_platform is null
      and a.parent_asset_id is null
      and a.parent_post_id is null
      and a.parent_capsule_id is null
  ) then
    raise exception 'Curated and remixed images need a source before publishing' using errcode = '23514';
  end if;

  if v_previous_id is not null then
    update public.capsule_revisions
      set state = 'archived', updated_at = v_now
      where id = v_previous_id and state = 'published';
  end if;

  update public.capsule_revisions
    set state = 'published', published_at = v_now, updated_at = v_now
    where id = v_draft_id and state = 'draft';
  if not found then
    raise exception 'Current revision is not a draft' using errcode = '23514';
  end if;

  select coalesce(max(r.revision_number), 0) + 1 into v_revision_number
  from public.capsule_revisions r where r.capsule_id = p_capsule_id;

  insert into public.capsule_revisions (
    id, capsule_id, revision_number, state, title, deck, theme_key,
    background_color, text_color, accent_color, cover_piece_id
  )
  select v_new_draft_id, capsule_id, v_revision_number, 'draft', title, deck, theme_key,
         background_color, text_color, accent_color, cover_piece_id
  from public.capsule_revisions where id = v_draft_id;

  for v_block in
    select * from public.capsule_blocks where revision_id = v_draft_id order by position
  loop
    v_new_block_id := gen_random_uuid();
    insert into public.capsule_blocks (id, revision_id, block_type, position, variant, config)
    values (v_new_block_id, v_new_draft_id, v_block.block_type, v_block.position, v_block.variant, v_block.config);

    insert into public.capsule_block_pieces (
      block_id, piece_id, position, crop_mode, focal_x, focal_y, caption, alt_text
    )
    select v_new_block_id, piece_id, position, crop_mode, focal_x, focal_y, caption, alt_text
    from public.capsule_block_pieces where block_id = v_block.id order by position;
  end loop;

  update public.capsules_v2
    set current_published_revision_id = v_draft_id,
        current_draft_revision_id = v_new_draft_id,
        updated_at = v_now
    where id = p_capsule_id;

  select coalesce(max(pc.position), -1) + 1 into v_profile_position
  from public.profile_capsules pc where pc.user_id = v_user_id;
  insert into public.profile_capsules (user_id, capsule_id, position, is_visible)
  values (v_user_id, p_capsule_id, v_profile_position, true)
  on conflict (user_id, capsule_id) do update set is_visible = true;

  insert into public.world_settings (user_id, theme_key, opening_capsule_id)
  values (v_user_id, 'monograph', p_capsule_id)
  on conflict (user_id) do update
    set opening_capsule_id = coalesce(public.world_settings.opening_capsule_id, excluded.opening_capsule_id);

  update public.profiles
    set is_published = true,
        published_at = coalesce(published_at, v_now)
    where id = v_user_id;

  return jsonb_build_object(
    'publishedRevisionId', v_draft_id,
    'draftRevisionId', v_new_draft_id,
    'publishedAt', v_now
  );
end;
$$;

revoke all on function public.publish_capsule(uuid) from public;
grant execute on function public.publish_capsule(uuid) to authenticated, service_role;

create or replace function public.unpublish_capsule(p_capsule_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_revision_id uuid;
begin
  select c.current_published_revision_id into v_revision_id
  from public.capsules_v2 c
  where c.id = p_capsule_id and c.user_id = auth.uid() and c.status = 'active'
  for update;
  if not found then
    raise exception 'Capsule not found' using errcode = 'P0002';
  end if;

  update public.capsules_v2 set current_published_revision_id = null
  where id = p_capsule_id;
  update public.capsule_revisions set state = 'archived'
  where id = v_revision_id and state = 'published';
  update public.profile_capsules set is_visible = false
  where user_id = auth.uid() and capsule_id = p_capsule_id;
  update public.world_settings set opening_capsule_id = null
  where user_id = auth.uid() and opening_capsule_id = p_capsule_id;
end;
$$;

revoke all on function public.unpublish_capsule(uuid) from public;
grant execute on function public.unpublish_capsule(uuid) to authenticated, service_role;

create or replace function public.unpublish_world()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles
  set is_published = false, published_at = null
  where id = auth.uid();
$$;

revoke all on function public.unpublish_world() from public;
grant execute on function public.unpublish_world() to authenticated, service_role;

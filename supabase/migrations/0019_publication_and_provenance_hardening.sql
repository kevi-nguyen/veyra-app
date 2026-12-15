-- Harden publication validation, provenance repair, and client write grants.

create or replace function public.validate_capsule_revision(
  p_revision_id uuid,
  p_owner_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_revision public.capsule_revisions%rowtype;
  v_capsule public.capsules_v2%rowtype;
  v_block_count integer;
  v_piece_count integer;
begin
  select * into v_revision from public.capsule_revisions where id = p_revision_id;
  if not found then
    raise exception 'VEYRA_PUB_REVISION_NOT_FOUND' using errcode = '23514';
  end if;
  select * into v_capsule from public.capsules_v2 where id = v_revision.capsule_id;
  if not found or v_capsule.status <> 'active' then
    raise exception 'VEYRA_PUB_CAPSULE_INACTIVE' using errcode = '23514';
  end if;
  if p_owner_id is not null and v_capsule.user_id <> p_owner_id then
    raise exception 'VEYRA_PUB_NOT_OWNER' using errcode = '42501';
  end if;
  if v_revision.state <> 'draft' then
    raise exception 'VEYRA_PUB_NOT_DRAFT' using errcode = '23514';
  end if;
  if char_length(trim(v_revision.title)) not between 1 and 120
     or (v_revision.deck is not null and char_length(v_revision.deck) > 280)
     or v_revision.theme_key not in ('monograph', 'journal', 'poster') then
    raise exception 'VEYRA_PUB_REVISION_METADATA' using errcode = '23514';
  end if;

  select count(*) into v_block_count from public.capsule_blocks where revision_id = p_revision_id;
  if v_block_count not between 1 and 14 then
    raise exception 'VEYRA_PUB_BLOCK_COUNT' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.capsule_blocks b
    where b.revision_id = p_revision_id and (
      b.block_type not in ('hero', 'spread', 'sequence', 'text', 'palette')
      or b.variant is null
      or (b.block_type = 'hero' and b.variant not in ('quiet', 'inset', 'type-over-image'))
      or (b.block_type = 'spread' and b.variant not in ('full', 'inset', 'bleed'))
      or (b.block_type = 'sequence' and b.variant not in ('stack', 'pair', 'triptych'))
      or (b.block_type = 'text' and b.variant not in ('note', 'lede'))
      or (b.block_type = 'palette' and b.variant not in ('swatches', 'band'))
    )
  ) then
    raise exception 'VEYRA_PUB_BLOCK_GRAMMAR' using errcode = '23514';
  end if;
  if exists (
    select 1
    from public.capsule_blocks b
    left join lateral (
      select count(*)::integer as count from public.capsule_block_pieces bp where bp.block_id = b.id
    ) placed on true
    where b.revision_id = p_revision_id and (
      (b.block_type in ('hero', 'spread') and placed.count <> 1)
      or (b.block_type = 'sequence' and placed.count not between 1 and 3)
      or (b.block_type in ('text', 'palette') and placed.count <> 0)
    )
  ) then
    raise exception 'VEYRA_PUB_PLACEMENT_COUNT' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.capsule_blocks b
    where b.revision_id = p_revision_id and (
      jsonb_typeof(coalesce(b.config, '{}'::jsonb)) <> 'object'
      or (b.block_type in ('hero', 'spread', 'sequence') and coalesce(b.config, '{}'::jsonb) <> '{}'::jsonb)
      or (b.block_type = 'text' and (
        b.config ? 'colors' or char_length(trim(coalesce(b.config->>'body', ''))) not between 1 and 1000
      ))
      or (b.block_type = 'palette' and (
        b.config ? 'body'
        or coalesce(jsonb_typeof(b.config->'colors'), 'null') <> 'array'
        or jsonb_array_length(coalesce(b.config->'colors', '[]'::jsonb)) not between 2 and 5
        or exists (
          select 1 from jsonb_array_elements_text(coalesce(b.config->'colors', '[]'::jsonb)) color(value)
          where color.value !~ '^#[0-9a-fA-F]{6}$'
        )
      ))
    )
  ) then
    raise exception 'VEYRA_PUB_BLOCK_CONFIG' using errcode = '23514';
  end if;

  select count(distinct bp.piece_id) into v_piece_count
  from public.capsule_blocks b join public.capsule_block_pieces bp on bp.block_id = b.id
  where b.revision_id = p_revision_id;
  if v_piece_count not between 4 and 10 then
    raise exception 'VEYRA_PUB_PIECE_COUNT' using errcode = '23514';
  end if;
  if exists (
    select bp.piece_id from public.capsule_blocks b
    join public.capsule_block_pieces bp on bp.block_id = b.id
    where b.revision_id = p_revision_id
    group by bp.piece_id having count(*) > 1
  ) then
    raise exception 'VEYRA_PUB_DUPLICATE_PIECE' using errcode = '23514';
  end if;
  if (select count(*) from public.capsule_blocks where revision_id = p_revision_id and block_type = 'hero') <> 1
     or not exists (
       select 1 from public.capsule_blocks b
       join public.capsule_block_pieces bp on bp.block_id = b.id
       where b.revision_id = p_revision_id and b.block_type = 'hero'
         and bp.piece_id = v_revision.cover_piece_id
     ) then
    raise exception 'VEYRA_PUB_HERO' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.capsule_blocks b
    join public.capsule_block_pieces bp on bp.block_id = b.id
    where b.revision_id = p_revision_id and (
      bp.crop_mode not in ('cover', 'contain')
      or bp.focal_x not between 0 and 1 or bp.focal_y not between 0 and 1
      or char_length(coalesce(bp.caption, '')) > 500
      or char_length(coalesce(bp.alt_text, '')) > 500
      or char_length(trim(coalesce(bp.alt_text, ''))) = 0
      or lower(trim(bp.alt_text)) in ('image', 'image in this capsule')
    )
  ) then
    raise exception 'VEYRA_PUB_IMAGE_METADATA' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.capsule_blocks b
    join public.capsule_block_pieces bp on bp.block_id = b.id
    join public.pieces p on p.id = bp.piece_id
    left join public.image_pieces ip on ip.piece_id = p.id
    left join public.visual_assets a on a.id = ip.asset_id
    where b.revision_id = p_revision_id and (
      p.status <> 'active' or p.kind <> 'image' or a.id is null or a.status <> 'active'
    )
  ) then
    raise exception 'VEYRA_PUB_INACTIVE_MEDIA' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.capsule_blocks b
    join public.capsule_block_pieces bp on bp.block_id = b.id
    join public.image_pieces ip on ip.piece_id = bp.piece_id
    join public.visual_assets a on a.id = ip.asset_id
    where b.revision_id = p_revision_id and a.origin_type in ('curated', 'remix')
      and nullif(trim(a.source_url), '') is null
      and nullif(trim(a.source_creator_name), '') is null
      and nullif(trim(a.source_platform), '') is null
      and a.parent_asset_id is null and a.parent_post_id is null and a.parent_capsule_id is null
  ) then
    raise exception 'VEYRA_PUB_PROVENANCE_REQUIRED' using errcode = '23514';
  end if;
end;
$$;

revoke all on function public.validate_capsule_revision(uuid, uuid) from public;
grant execute on function public.validate_capsule_revision(uuid, uuid) to authenticated, service_role;

-- Keep the transition trigger as the in-transaction defense for direct writes.
alter function public.publish_capsule(uuid) rename to publish_capsule_validated_impl;
create function public.publish_capsule(p_capsule_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_revision_id uuid;
begin
  select current_draft_revision_id into v_revision_id
  from public.capsules_v2 where id = p_capsule_id and user_id = auth.uid();
  if v_revision_id is null then raise exception 'Draft Capsule not found' using errcode = 'P0002'; end if;
  perform public.validate_capsule_revision(v_revision_id, auth.uid());
  return public.publish_capsule_validated_impl(p_capsule_id);
end;
$$;
revoke all on function public.publish_capsule(uuid) from public;
revoke all on function public.publish_capsule_validated_impl(uuid) from public;
revoke all on function public.publish_capsule_validated_impl(uuid) from authenticated, service_role;
grant execute on function public.publish_capsule(uuid) to authenticated, service_role;

create or replace function public.enforce_capsule_publication_contract()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.state = 'published' and old.state <> 'published' then
    perform public.validate_capsule_revision(new.id, null);
  end if;
  return new;
end;
$$;
drop trigger if exists enforce_capsule_publication_contract on public.capsule_revisions;
create trigger enforce_capsule_publication_contract
  before update of state on public.capsule_revisions
  for each row execute function public.enforce_capsule_publication_contract();

create or replace function public.update_piece_provenance(p_piece_id uuid, p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_asset public.visual_assets%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_patch) key where key not in ('sourceUrl', 'sourceCreatorName', 'sourcePlatform')) then
    raise exception 'Invalid provenance patch' using errcode = '22023';
  end if;
  select a.* into v_asset from public.pieces p
  join public.image_pieces ip on ip.piece_id = p.id
  join public.visual_assets a on a.id = ip.asset_id
  where p.id = p_piece_id and p.user_id = auth.uid() and a.user_id = auth.uid() and p.status = 'active'
  for update of a;
  if not found then raise exception 'Piece not found' using errcode = 'P0002'; end if;
  if (p_patch ? 'sourceUrl') and nullif(trim(p_patch->>'sourceUrl'), '') is not null and (
    char_length(trim(p_patch->>'sourceUrl')) > 2048 or trim(p_patch->>'sourceUrl') !~* '^https?://[^[:space:]]+$'
  ) then raise exception 'Source URL must be a valid http(s) URL' using errcode = '22023'; end if;
  if (p_patch ? 'sourceCreatorName') and char_length(coalesce(p_patch->>'sourceCreatorName', '')) > 200 then
    raise exception 'Source creator is too long' using errcode = '22023';
  end if;
  if (p_patch ? 'sourcePlatform') and char_length(coalesce(p_patch->>'sourcePlatform', '')) > 120 then
    raise exception 'Source platform is too long' using errcode = '22023';
  end if;
  update public.visual_assets set
    source_url = case when p_patch ? 'sourceUrl' then nullif(trim(p_patch->>'sourceUrl'), '') else source_url end,
    source_creator_name = case when p_patch ? 'sourceCreatorName' then nullif(trim(p_patch->>'sourceCreatorName'), '') else source_creator_name end,
    source_platform = case when p_patch ? 'sourcePlatform' then nullif(trim(p_patch->>'sourcePlatform'), '') else source_platform end
  where id = v_asset.id
  returning * into v_asset;
  return jsonb_build_object('pieceId', p_piece_id, 'assetId', v_asset.id, 'sourceUrl', v_asset.source_url,
    'sourceCreatorName', v_asset.source_creator_name, 'sourcePlatform', v_asset.source_platform);
end;
$$;
revoke all on function public.update_piece_provenance(uuid, jsonb) from public;
grant execute on function public.update_piece_provenance(uuid, jsonb) to authenticated, service_role;

-- Draft and publication writes must use their transactional commands.
revoke insert, update, delete on public.capsule_blocks from authenticated;
revoke insert, update, delete on public.capsule_block_pieces from authenticated;
revoke insert, update, delete on public.capsule_revisions from authenticated;
grant select on public.capsule_blocks, public.capsule_block_pieces, public.capsule_revisions to authenticated;

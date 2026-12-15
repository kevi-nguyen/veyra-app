-- Add atomic Capsule draft document saves.
--
-- Replacing a document with individual PostgREST writes can expose a half-saved
-- order and collides with the unique (revision_id, position) constraint during
-- reorder. This RPC validates the bounded V0 payload and replaces the draft's
-- blocks + placements in one transaction. Published revisions remain
-- unreachable because owns_draft_revision is checked before every write.

create or replace function public.save_capsule_draft(
  p_capsule_id uuid,
  p_title text,
  p_deck text,
  p_theme_key text,
  p_cover_piece_id uuid,
  p_blocks jsonb
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_revision_id uuid;
  v_block jsonb;
  v_placement jsonb;
  v_block_id uuid;
  v_block_position integer := 0;
  v_piece_position integer;
  v_saved_at timestamptz := clock_timestamp();
  v_piece_count integer := 0;
begin
  select c.current_draft_revision_id
    into v_revision_id
  from public.capsules_v2 c
  where c.id = p_capsule_id
    and c.user_id = auth.uid()
    and c.status = 'active'
  for update;

  if v_revision_id is null or not public.owns_draft_revision(v_revision_id) then
    raise exception 'Draft Capsule not found' using errcode = 'P0002';
  end if;
  if char_length(trim(p_title)) not between 1 and 120 then
    raise exception 'Title must contain 1 to 120 characters' using errcode = '22023';
  end if;
  if p_deck is not null and char_length(p_deck) > 280 then
    raise exception 'Deck must contain at most 280 characters' using errcode = '22023';
  end if;
  if p_theme_key is null or p_theme_key not in ('monograph', 'journal', 'poster') then
    raise exception 'Unsupported theme' using errcode = '22023';
  end if;
  if p_blocks is null or jsonb_typeof(p_blocks) <> 'array' or jsonb_array_length(p_blocks) > 14 then
    raise exception 'Blocks must be an array with at most 14 entries' using errcode = '22023';
  end if;
  if p_cover_piece_id is not null and not public.owns_piece(p_cover_piece_id) then
    raise exception 'Cover Piece is not owned by caller' using errcode = '42501';
  end if;

  update public.capsule_revisions
  set title = trim(p_title),
      deck = nullif(trim(coalesce(p_deck, '')), ''),
      theme_key = p_theme_key,
      cover_piece_id = p_cover_piece_id,
      updated_at = v_saved_at
  where id = v_revision_id;

  -- Draft lists order by the Capsule timestamp. Keep it in lockstep with the
  -- edited revision so an older Capsule moves to the front after a save.
  update public.capsules_v2
  set updated_at = v_saved_at
  where id = p_capsule_id;

  delete from public.capsule_blocks where revision_id = v_revision_id;

  for v_block in select value from jsonb_array_elements(p_blocks)
  loop
    if (v_block->>'type') not in ('hero', 'spread', 'sequence', 'text', 'palette') then
      raise exception 'Unsupported block type' using errcode = '22023';
    end if;
    if jsonb_typeof(coalesce(v_block->'config', '{}'::jsonb)) <> 'object'
       or jsonb_typeof(coalesce(v_block->'placements', '[]'::jsonb)) <> 'array'
       or jsonb_array_length(coalesce(v_block->'placements', '[]'::jsonb)) > 3 then
      raise exception 'Invalid block payload' using errcode = '22023';
    end if;
    if ((v_block->>'type') = 'hero' and (v_block->>'variant') not in ('quiet', 'inset', 'type-over-image'))
       or ((v_block->>'type') = 'spread' and (v_block->>'variant') not in ('full', 'inset', 'bleed'))
       or ((v_block->>'type') = 'sequence' and (v_block->>'variant') not in ('stack', 'pair', 'triptych'))
       or ((v_block->>'type') = 'text' and (v_block->>'variant') not in ('note', 'lede'))
       or ((v_block->>'type') = 'palette' and (v_block->>'variant') not in ('swatches', 'band')) then
      raise exception 'Unsupported block variant' using errcode = '22023';
    end if;
    if ((v_block->>'type') in ('hero', 'spread') and jsonb_array_length(coalesce(v_block->'placements', '[]'::jsonb)) <> 1)
       or ((v_block->>'type') = 'sequence' and jsonb_array_length(coalesce(v_block->'placements', '[]'::jsonb)) not between 1 and 3)
       or ((v_block->>'type') in ('text', 'palette') and jsonb_array_length(coalesce(v_block->'placements', '[]'::jsonb)) <> 0) then
      raise exception 'Invalid placement count for block type' using errcode = '22023';
    end if;

    insert into public.capsule_blocks (revision_id, block_type, position, variant, config)
    values (
      v_revision_id,
      v_block->>'type',
      v_block_position,
      nullif(v_block->>'variant', ''),
      coalesce(v_block->'config', '{}'::jsonb)
    ) returning id into v_block_id;

    v_piece_position := 0;
    for v_placement in select value from jsonb_array_elements(coalesce(v_block->'placements', '[]'::jsonb))
    loop
      if not public.owns_piece((v_placement->>'pieceId')::uuid) then
        raise exception 'Placed Piece is not owned by caller' using errcode = '42501';
      end if;
      if coalesce((v_placement->>'focalX')::numeric, 0.5) not between 0 and 1
         or coalesce((v_placement->>'focalY')::numeric, 0.5) not between 0 and 1 then
        raise exception 'Focal point must be between 0 and 1' using errcode = '22023';
      end if;
      if coalesce(v_placement->>'cropMode', 'cover') not in ('cover', 'contain') then
        raise exception 'Unsupported crop mode' using errcode = '22023';
      end if;

      insert into public.capsule_block_pieces
        (block_id, piece_id, position, crop_mode, focal_x, focal_y, caption, alt_text)
      values (
        v_block_id,
        (v_placement->>'pieceId')::uuid,
        v_piece_position,
        coalesce(v_placement->>'cropMode', 'cover'),
        coalesce((v_placement->>'focalX')::numeric, 0.5),
        coalesce((v_placement->>'focalY')::numeric, 0.5),
        nullif(v_placement->>'caption', ''),
        nullif(v_placement->>'altText', '')
      );
      v_piece_count := v_piece_count + 1;
      if v_piece_count > 10 then
        raise exception 'A draft may place at most 10 Pieces' using errcode = '22023';
      end if;
      v_piece_position := v_piece_position + 1;
    end loop;
    v_block_position := v_block_position + 1;
  end loop;

  if p_cover_piece_id is not null and not exists (
    select 1
    from public.capsule_blocks b
    join public.capsule_block_pieces bp on bp.block_id = b.id
    where b.revision_id = v_revision_id and bp.piece_id = p_cover_piece_id
  ) then
    raise exception 'Cover Piece must be placed in the document' using errcode = '22023';
  end if;

  return v_saved_at;
end;
$$;

revoke all on function public.save_capsule_draft(uuid, text, text, text, uuid, jsonb) from public;
grant execute on function public.save_capsule_draft(uuid, text, text, text, uuid, jsonb)
  to authenticated, service_role;

-- Add transactional Piece and draft-Capsule creation commands.
--
-- Both RPCs are SECURITY DEFINER (search_path='') so a Piece/Capsule and its
-- child rows are created in ONE transaction — a failed second insert can never
-- leave an orphaned half. They still enforce ownership themselves (definer
-- bypasses the RLS WITH CHECKs that would otherwise catch cross-owner binding).

-- ---------------------------------------------------------------------------
-- create_image_piece: wrap an existing (owned) visual_asset as a reusable image
-- Piece. The client uploads the asset first (useUploadAsset → visual_assets),
-- then calls this — so the pieces + image_pieces rows land atomically.
--
-- Idempotent: image_pieces.asset_id is UNIQUE and can only ever be written for
-- an owned asset (RLS §4.4 / this function's owns_asset gate), so if a Piece
-- already wraps this asset it is necessarily the caller's; return it instead of
-- raising 23505, making a retry after a lost response safe (§1 recovery).
-- ---------------------------------------------------------------------------

create function public.create_image_piece(
  p_asset_id uuid,
  p_default_alt_text text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_piece_id uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if not public.owns_asset(p_asset_id) then
    raise exception 'asset not owned by caller' using errcode = '42501';
  end if;

  select ip.piece_id into v_piece_id
  from public.image_pieces ip
  where ip.asset_id = p_asset_id;
  if v_piece_id is not null then
    return v_piece_id;
  end if;

  insert into public.pieces (user_id, kind, status)
    values (v_uid, 'image', 'active')
    returning id into v_piece_id;

  insert into public.image_pieces (piece_id, asset_id, default_alt_text)
    values (v_piece_id, p_asset_id, p_default_alt_text);

  return v_piece_id;
end;
$$;

revoke all on function public.create_image_piece(uuid, text) from public;
grant execute on function public.create_image_piece(uuid, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- create_draft_capsule: seed an empty draft Capsule the caller owns — the
-- ownership seam Phase 4's composition editor fills in. Creates capsules_v2 +
-- revision 1 (state='draft') and points current_draft_revision_id at it in the
-- same txn (the pointer FK is DEFERRABLE, and the revision exists before the
-- update regardless). Slug format / length are enforced by the table CHECKs;
-- a duplicate (user_id, slug) surfaces as 23505 for the caller to handle.
-- ---------------------------------------------------------------------------

create function public.create_draft_capsule(
  p_slug text,
  p_title text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_capsule_id uuid;
  v_revision_id uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  insert into public.capsules_v2 (user_id, slug, status)
    values (v_uid, p_slug, 'active')
    returning id into v_capsule_id;

  insert into public.capsule_revisions (capsule_id, revision_number, state, title)
    values (v_capsule_id, 1, 'draft', p_title)
    returning id into v_revision_id;

  update public.capsules_v2
    set current_draft_revision_id = v_revision_id
    where id = v_capsule_id;

  return v_capsule_id;
end;
$$;

revoke all on function public.create_draft_capsule(text, text) from public;
grant execute on function public.create_draft_capsule(text, text)
  to authenticated, service_role;

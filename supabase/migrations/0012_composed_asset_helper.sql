-- Add public-media authorization for composed Pieces.
--
-- composed_asset_is_public is the P5 replacement for asset_publicly_placed on
-- the new domain. It is CREATED ALONGSIDE the old helper and is NOT wired into
-- media_select / visual_assets_select here — that switch is "the single most
-- security-sensitive change in the cutover" and ships at P5 with its own
-- two-account + anonymous storage tests (map §3D). In P2 the helper is proven
-- in isolation by the RLS suite.

-- ---------------------------------------------------------------------------
-- piece_publicly_placed: a Piece is public iff it is reachable through the
-- CURRENT PUBLISHED revision of a public active Capsule on a published profile —
-- as a placed block piece (a), the revision cover (b), or the world cover (c).
-- Never public merely because its owner is.
-- ---------------------------------------------------------------------------

create function public.piece_publicly_placed(piece uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    -- (a) placed as a block piece in a current published revision
    exists (
      select 1
      from public.capsule_block_pieces bp
      join public.capsule_blocks bk on bk.id = bp.block_id
      join public.capsules_v2 c on c.current_published_revision_id = bk.revision_id
      join public.profiles pr on pr.id = c.user_id
      where bp.piece_id = piece
        and c.status = 'active'
        and pr.is_published
    )
    -- (b) cover of a current published revision
    or exists (
      select 1
      from public.capsule_revisions r
      join public.capsules_v2 c on c.current_published_revision_id = r.id
      join public.profiles pr on pr.id = c.user_id
      where r.cover_piece_id = piece
        and c.status = 'active'
        and pr.is_published
    )
    -- (c) world cover of a published profile
    or exists (
      select 1
      from public.world_settings w
      join public.profiles pr on pr.id = w.user_id
      where w.cover_piece_id = piece
        and pr.is_published
    );
$$;

-- ---------------------------------------------------------------------------
-- composed_asset_is_public: an asset is public iff it backs an active image
-- Piece that is publicly placed. Mirrors asset_publicly_placed's contract for
-- the new domain (§7.5/§14.4).
-- ---------------------------------------------------------------------------

create function public.composed_asset_is_public(asset uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.image_pieces ip
    join public.pieces p on p.id = ip.piece_id
    where ip.asset_id = asset
      and p.status = 'active'
      and public.piece_publicly_placed(ip.piece_id)
  );
$$;

grant execute on function public.piece_publicly_placed(uuid)
  to anon, authenticated, service_role;
grant execute on function public.composed_asset_is_public(uuid)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Public-read policies for Pieces / image_pieces (OR'd with the owner/admin
-- policies from 0007). A Piece becomes anon-readable only via the placement
-- path above — the same principle as visual_assets + asset_publicly_placed.
-- ---------------------------------------------------------------------------

create policy "pieces_select_public" on public.pieces
  for select to anon, authenticated
  using (status = 'active' and public.piece_publicly_placed(id));

create policy "image_pieces_select_public" on public.image_pieces
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.pieces p
      where p.id = piece_id
        and p.status = 'active'
        and public.piece_publicly_placed(p.id)
    )
  );

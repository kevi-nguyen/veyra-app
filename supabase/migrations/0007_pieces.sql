-- Add reusable image Pieces and cross-owner binding protection.
--
-- A Piece is the reusable creation ingredient; `image_pieces` binds a Piece to
-- an existing visual_asset. The sharpest security edge in P2 is here: a plain
-- FK proves a target EXISTS, not that the caller OWNS it, and a row's WITH
-- CHECK only sees that row's own columns — so neither stops an owner from
-- binding their image_piece to a VICTIM's asset_id by UUID. If that were
-- allowed, placing the Piece in a published Capsule would flip
-- composed_asset_is_public(victim_asset) to true and leak private media (§5.3,
-- §14.4). The owns_asset / owns_piece predicates below close that.
--
-- Public readability of a Piece is added in 0012 (it needs the full placement
-- chain + helper). In this file Pieces are owner/admin-only; the public-read
-- policy is OR'd in later.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.pieces (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- V0 supports only image Pieces; kept as text+CHECK so new kinds are additive.
  kind text not null default 'image' check (kind in ('image')),
  status public.content_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.image_pieces (
  piece_id uuid primary key references public.pieces (id) on delete cascade,
  -- on delete NO ACTION DEFERRABLE INITIALLY DEFERRED — deliberately NOT RESTRICT
  -- and NOT plain NO ACTION. Each part matters:
  --   * A STANDALONE delete of a bound asset is still REJECTED (23503): the
  --     image_piece still references it. INITIALLY DEFERRED means the check runs
  --     at COMMIT (not on the statement), but a standalone delete has nothing
  --     that also clears the binding, so it still violates and aborts.
  --   * A profile/account delete cascades into visual_assets AND pieces on
  --     SEPARATE branches. RESTRICT fires immediately mid-cascade; and plain
  --     (non-deferrable) NO ACTION still fires at end-of-statement for the
  --     visual_assets branch — BEFORE the pieces→image_pieces cascade has cleared
  --     this binding — so BOTH abort account deletion. (Proven empirically: the
  --     NO-ACTION-only attempt still failed the Section 13 cascade test.)
  --   * DEFERRABLE INITIALLY DEFERRED postpones the check to COMMIT, by which
  --     point the pieces cascade has removed the referencing image_piece, so the
  --     check finds nothing to violate and the cascade succeeds.
  -- unique: one image Piece per asset in V0.
  asset_id uuid not null unique
    references public.visual_assets (id) on delete no action
    deferrable initially deferred,
  default_alt_text text
    check (default_alt_text is null or char_length(default_alt_text) <= 300)
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------

create index pieces_user_id_created_idx on public.pieces (user_id, created_at desc);
-- Library listing: the owner's active Pieces.
create index pieces_owner_active_idx on public.pieces (user_id)
  where status = 'active';

create trigger set_updated_at before update on public.pieces
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Grants (explicit per migration — tightened default privileges). anon gets
-- SELECT only (gated by the placement RLS added in 0012).
-- ---------------------------------------------------------------------------

grant select on public.pieces to anon;
grant select, insert, update, delete on public.pieces to authenticated;
grant select, insert, update, delete on public.pieces to service_role;

grant select on public.image_pieces to anon;
grant select, insert, update, delete on public.image_pieces to authenticated;
grant select, insert, update, delete on public.image_pieces to service_role;

-- ---------------------------------------------------------------------------
-- Ownership predicates (§5.3). SECURITY DEFINER so the check is not filtered by
-- the caller's RLS; search_path='' so every reference is schema-qualified. Each
-- reads ONLY the owner column of its target and returns a boolean.
-- ---------------------------------------------------------------------------

create function public.owns_asset(asset uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.visual_assets a
    where a.id = asset and a.user_id = auth.uid()
  );
$$;

create function public.owns_piece(piece uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.pieces p
    where p.id = piece and p.user_id = auth.uid()
  );
$$;

grant execute on function public.owns_asset(uuid) to anon, authenticated, service_role;
grant execute on function public.owns_piece(uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.pieces enable row level security;
alter table public.image_pieces enable row level security;

-- pieces: owner/admin here; public placement path OR'd in 0012.
create policy "pieces_select_own" on public.pieces
  for select to anon, authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "pieces_insert_own" on public.pieces
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "pieces_update_own" on public.pieces
  for update to authenticated
  using (user_id = (select auth.uid()) and status = 'active')
  with check (user_id = (select auth.uid()));

create policy "pieces_delete_own" on public.pieces
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- image_pieces: inherits Piece readability (owner/admin here; public in 0012).
create policy "image_pieces_select_own" on public.image_pieces
  for select to anon, authenticated
  using (public.owns_piece(piece_id) or public.is_admin());

-- Cross-owner FK binding forbidden — HIGHEST-SEVERITY case (§4.4/§5.3): both the
-- Piece and the asset must belong to auth.uid(). Without owns_asset here an
-- owner could bind their Piece to a victim's asset and leak it on publish.
create policy "image_pieces_insert_own" on public.image_pieces
  for insert to authenticated
  with check (public.owns_piece(piece_id) and public.owns_asset(asset_id));

create policy "image_pieces_update_own" on public.image_pieces
  for update to authenticated
  using (public.owns_piece(piece_id))
  with check (public.owns_piece(piece_id) and public.owns_asset(asset_id));

create policy "image_pieces_delete_own" on public.image_pieces
  for delete to authenticated
  using (public.owns_piece(piece_id));

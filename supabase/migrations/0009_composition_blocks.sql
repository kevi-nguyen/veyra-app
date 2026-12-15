-- Add Capsule composition blocks and Piece placements.
--
-- PROVISIONAL (§2): "composition = ordered blocks" and the block grammar
-- (hero/spread/sequence/text/palette/colophon…) are Artifact-Readiness fixtures, NOT yet
-- confirmed. So block_type / variant are `text` with NO CHECK/enum and `config`
-- is opaque jsonb; validity is enforced only in application schemas until
-- §18.12 resolves. If Artifact Readiness Review collapses blocks into revision-level data, THIS is
-- the file that changes; the others are grammar-independent.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.capsule_blocks (
  id uuid primary key default gen_random_uuid(),
  revision_id uuid not null references public.capsule_revisions (id) on delete cascade,
  block_type text not null,        -- PROVISIONAL: NO CHECK until Artifact Readiness Review §18.12
  position integer not null,
  variant text,                    -- PROVISIONAL
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (revision_id, position)
);

create table public.capsule_block_pieces (
  block_id uuid not null references public.capsule_blocks (id) on delete cascade,
  -- on delete NO ACTION DEFERRABLE INITIALLY DEFERRED (same cross-branch cascade
  -- reasoning as image_pieces.asset_id in 0007). INITIALLY DEFERRED runs the
  -- check at COMMIT, but a standalone delete of a placed Piece has nothing to
  -- also clear the binding, so it is still REJECTED (23503). Meanwhile the owner
  -- cascade removes `pieces` and the `capsule_block_pieces` branch in separate
  -- steps, and plain NO ACTION fires on the pieces branch too early and aborts
  -- the cascade; deferring the check to COMMIT lets both branches clear first.
  piece_id uuid not null
    references public.pieces (id) on delete no action
    deferrable initially deferred,
  position integer not null default 0,
  crop_mode text,
  focal_x numeric check (focal_x is null or (focal_x >= 0 and focal_x <= 1)),
  focal_y numeric check (focal_y is null or (focal_y >= 0 and focal_y <= 1)),
  caption text,
  alt_text text,
  created_at timestamptz not null default now(),
  primary key (block_id, position)
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------

create index capsule_blocks_revision_idx on public.capsule_blocks (revision_id);
-- Reverse lookup: public-media authorization (piece_publicly_placed, 0012) and
-- deletion protection.
create index capsule_block_pieces_piece_id_idx
  on public.capsule_block_pieces (piece_id);

create trigger set_updated_at before update on public.capsule_blocks
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

grant select on public.capsule_blocks to anon;
grant select, insert, update, delete on public.capsule_blocks to authenticated;
grant select, insert, update, delete on public.capsule_blocks to service_role;

grant select on public.capsule_block_pieces to anon;
grant select, insert, update, delete on public.capsule_block_pieces to authenticated;
grant select, insert, update, delete on public.capsule_block_pieces to service_role;

-- ---------------------------------------------------------------------------
-- RLS. Reads inherit revision visibility (owner sees drafts; anon sees only the
-- current published revision). Writes are draft-only (owns_draft_revision).
-- ---------------------------------------------------------------------------

alter table public.capsule_blocks enable row level security;
alter table public.capsule_block_pieces enable row level security;

-- capsule_blocks -----------------------------------------------------------
create policy "capsule_blocks_select" on public.capsule_blocks
  for select to anon, authenticated
  using (
    public.owns_revision(revision_id)
    or public.is_admin()
    or public.published_revision_is_public(revision_id)
  );

create policy "capsule_blocks_insert_own" on public.capsule_blocks
  for insert to authenticated
  with check (public.owns_draft_revision(revision_id));

create policy "capsule_blocks_update_own" on public.capsule_blocks
  for update to authenticated
  using (public.owns_draft_revision(revision_id))
  with check (public.owns_draft_revision(revision_id));

create policy "capsule_blocks_delete_own" on public.capsule_blocks
  for delete to authenticated
  using (public.owns_draft_revision(revision_id));

-- capsule_block_pieces -----------------------------------------------------
create policy "capsule_block_pieces_select" on public.capsule_block_pieces
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.capsule_blocks bk
      where bk.id = block_id
        and (
          public.owns_revision(bk.revision_id)
          or public.published_revision_is_public(bk.revision_id)
        )
    )
    or public.is_admin()
  );

-- Cross-owner placement forbidden (§4.9/§5.3): the Piece must be the writer's
-- AND the target block must belong to the writer's OWN draft revision.
create policy "capsule_block_pieces_insert_own" on public.capsule_block_pieces
  for insert to authenticated
  with check (
    public.owns_piece(piece_id)
    and exists (
      select 1 from public.capsule_blocks bk
      where bk.id = block_id and public.owns_draft_revision(bk.revision_id)
    )
  );

create policy "capsule_block_pieces_update_own" on public.capsule_block_pieces
  for update to authenticated
  using (
    exists (
      select 1 from public.capsule_blocks bk
      where bk.id = block_id and public.owns_draft_revision(bk.revision_id)
    )
  )
  with check (
    public.owns_piece(piece_id)
    and exists (
      select 1 from public.capsule_blocks bk
      where bk.id = block_id and public.owns_draft_revision(bk.revision_id)
    )
  );

create policy "capsule_block_pieces_delete_own" on public.capsule_block_pieces
  for delete to authenticated
  using (
    exists (
      select 1 from public.capsule_blocks bk
      where bk.id = block_id and public.owns_draft_revision(bk.revision_id)
    )
  );

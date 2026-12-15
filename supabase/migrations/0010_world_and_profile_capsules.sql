-- Add World settings and ordered profile Capsules.

-- ---------------------------------------------------------------------------
-- world_settings
-- ---------------------------------------------------------------------------

create table public.world_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  -- PROVISIONAL (§2): theme/type/transition grammar is Artifact-Readiness-dependent — text,
  -- no CHECK. Colours are grammar-independent, so hex is validated.
  theme_key text,
  accent_color text
    check (accent_color is null or accent_color ~ '^#[0-9a-fA-F]{6}$'),
  background_color text
    check (background_color is null or background_color ~ '^#[0-9a-fA-F]{6}$'),
  text_color text
    check (text_color is null or text_color ~ '^#[0-9a-fA-F]{6}$'),
  display_type_key text,
  body_type_key text,
  cover_piece_id uuid references public.pieces (id) on delete set null,
  opening_capsule_id uuid references public.capsules_v2 (id) on delete set null,
  transition_style text,
  updated_at timestamptz not null default now()
);

-- Backs piece_publicly_placed's world-cover lookup (0012).
create index world_settings_cover_piece_idx
  on public.world_settings (cover_piece_id)
  where cover_piece_id is not null;

create trigger set_updated_at before update on public.world_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- profile_capsules
-- ---------------------------------------------------------------------------

create table public.profile_capsules (
  user_id uuid not null references public.profiles (id) on delete cascade,
  capsule_id uuid not null references public.capsules_v2 (id) on delete cascade,
  position integer not null default 0,
  presentation_variant text,
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (user_id, capsule_id),
  unique (user_id, position)
);

create index profile_capsules_capsule_idx on public.profile_capsules (capsule_id);

-- ---------------------------------------------------------------------------
-- Grants. All world_settings/profile_capsules columns are owner-editable
-- (no publication columns live here), so full column UPDATE is fine; the FK
-- columns are ownership-bound in the WITH CHECK policies below.
-- ---------------------------------------------------------------------------

grant select on public.world_settings to anon;
grant select, insert, update, delete on public.world_settings to authenticated;
grant select, insert, update, delete on public.world_settings to service_role;

grant select on public.profile_capsules to anon;
grant select, insert, update, delete on public.profile_capsules to authenticated;
grant select, insert, update, delete on public.profile_capsules to service_role;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.world_settings enable row level security;
alter table public.profile_capsules enable row level security;

-- world_settings: readable with the profile once it is published. Cross-owner
-- FK binding forbidden (§5.3): cover Piece and opening Capsule must be the
-- owner's, and the opening Capsule must itself have a current published
-- revision (its own publication, independent of whether the profile is yet
-- published).
create policy "world_settings_select" on public.world_settings
  for select to anon, authenticated
  using (
    user_id = (select auth.uid())
    or public.is_admin()
    or exists (
      select 1 from public.profiles pr
      where pr.id = user_id and pr.is_published
    )
  );

create policy "world_settings_insert_own" on public.world_settings
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (cover_piece_id is null or public.owns_piece(cover_piece_id))
    and (
      opening_capsule_id is null
      or (
        public.owns_capsule(opening_capsule_id)
        and exists (
          select 1 from public.capsules_v2 c
          where c.id = opening_capsule_id
            and c.current_published_revision_id is not null
        )
      )
    )
  );

create policy "world_settings_update_own" on public.world_settings
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (cover_piece_id is null or public.owns_piece(cover_piece_id))
    and (
      opening_capsule_id is null
      or (
        public.owns_capsule(opening_capsule_id)
        and exists (
          select 1 from public.capsules_v2 c
          where c.id = opening_capsule_id
            and c.current_published_revision_id is not null
        )
      )
    )
  );

create policy "world_settings_delete_own" on public.world_settings
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- profile_capsules: owner must own the Capsule; public read is filtered to
-- visible entries pointing at public Capsules on a published profile.
create policy "profile_capsules_select" on public.profile_capsules
  for select to anon, authenticated
  using (
    user_id = (select auth.uid())
    or public.is_admin()
    or (
      is_visible
      and exists (
        select 1 from public.profiles pr
        where pr.id = user_id and pr.is_published
      )
      and public.capsule_v2_is_public(capsule_id)
    )
  );

create policy "profile_capsules_insert_own" on public.profile_capsules
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.owns_capsule(capsule_id)
  );

create policy "profile_capsules_update_own" on public.profile_capsules
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and public.owns_capsule(capsule_id)
  );

create policy "profile_capsules_delete_own" on public.profile_capsules
  for delete to authenticated
  using (user_id = (select auth.uid()));

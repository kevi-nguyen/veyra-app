-- Add staged Capsule identity, revisions, and ownership predicates.
--
-- §4.1 option B: this is `capsules_v2`, NOT `capsules`. The legacy `capsules`
-- table is untouched so `disable-flag → redeploy old app` stays clean after new
-- writes. capsules_v2 is renamed to `capsules` only in the single P7 cutover.
--
-- Publication is structurally impossible for a client here (§5.1):
--   * capsule_revisions client writes are draft-only (WITH CHECK state='draft',
--     no policy matches published/archived rows);
--   * state/published_at are OFF the client UPDATE allowlist and a table CHECK
--     forbids a draft ever carrying published_at;
--   * the capsules_v2 current_* pointers are OFF the allowlist — the draft
--     pointer moves only via set_current_draft_revision (validates the target is
--     a draft of the same Capsule), and the published pointer moves only via the
--     P5 publish RPC.
-- The draft→published transition ships at P5/Gate B, not here.

-- ---------------------------------------------------------------------------
-- capsules_v2 identity (pointer FKs added by ALTER after revisions exist).
-- ---------------------------------------------------------------------------

create table public.capsules_v2 (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9-]+$'),
  status public.content_status not null default 'active',
  -- Managed only by RPCs (see grants + set_current_draft_revision / P5 publish).
  current_draft_revision_id uuid,
  current_published_revision_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, slug)
);

-- ---------------------------------------------------------------------------
-- capsule_revisions: immutable-once-published editorial payload.
-- ---------------------------------------------------------------------------

create table public.capsule_revisions (
  id uuid primary key default gen_random_uuid(),
  capsule_id uuid not null references public.capsules_v2 (id) on delete cascade,
  revision_number integer not null,
  state text not null default 'draft'
    check (state in ('draft', 'published', 'archived')),
  title text not null check (char_length(title) between 1 and 120),
  deck text check (deck is null or char_length(deck) <= 280),
  -- PROVISIONAL (§2): theme grammar is Artifact-Readiness-dependent — text, no CHECK.
  theme_key text,
  background_color text
    check (background_color is null or background_color ~ '^#[0-9a-fA-F]{6}$'),
  text_color text
    check (text_color is null or text_color ~ '^#[0-9a-fA-F]{6}$'),
  accent_color text
    check (accent_color is null or accent_color ~ '^#[0-9a-fA-F]{6}$'),
  cover_piece_id uuid references public.pieces (id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (capsule_id, revision_number),
  -- Target for the composite pointer FKs below (proves a pointer stays within
  -- its own Capsule).
  unique (capsule_id, id),
  -- A draft can NEVER carry published_at (WITH CHECK on state alone would not
  -- stop this). Published/archived rows keep their timestamp (§4.7).
  check (state <> 'draft' or published_at is null)
);

-- At most one draft revision per Capsule.
create unique index capsule_revisions_one_draft_idx
  on public.capsule_revisions (capsule_id)
  where state = 'draft';
create index capsule_revisions_capsule_idx on public.capsule_revisions (capsule_id);
-- Backs piece_publicly_placed's cover lookup (0012).
create index capsule_revisions_cover_piece_idx
  on public.capsule_revisions (cover_piece_id)
  where cover_piece_id is not null;

create trigger set_updated_at before update on public.capsule_revisions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Composite pointer FKs (added now that both tables exist, §7.6 cycle). Each
-- pointer references capsule_revisions(capsule_id, id), so Capsule A can never
-- point at Capsule B's revision. DEFERRABLE INITIALLY DEFERRED so a Capsule and
-- its revisions can be created/removed within one transaction regardless of
-- statement order.
-- ---------------------------------------------------------------------------

alter table public.capsules_v2
  add constraint capsules_v2_current_draft_fkey
    foreign key (id, current_draft_revision_id)
    references public.capsule_revisions (capsule_id, id)
    deferrable initially deferred,
  add constraint capsules_v2_current_published_fkey
    foreign key (id, current_published_revision_id)
    references public.capsule_revisions (capsule_id, id)
    deferrable initially deferred;

create index capsules_v2_user_id_idx on public.capsules_v2 (user_id);
create index capsules_v2_published_idx
  on public.capsules_v2 (current_published_revision_id)
  where current_published_revision_id is not null;

-- ---------------------------------------------------------------------------
-- Grants. capsules_v2: clients may only edit `slug`; both pointer columns are
-- omitted so they move only via RPC. capsule_revisions: clients may edit the
-- editorial columns only; state/published_at/revision_number are omitted.
-- Table-level UPDATE is never granted to authenticated on these tables, so the
-- column allowlist is the whole client-writable surface.
-- ---------------------------------------------------------------------------

grant select on public.capsules_v2 to anon;
grant select, insert, delete on public.capsules_v2 to authenticated;
grant update (slug) on public.capsules_v2 to authenticated;
grant select, insert, update, delete on public.capsules_v2 to service_role;

grant select on public.capsule_revisions to anon;
grant select, insert, delete on public.capsule_revisions to authenticated;
grant update (title, deck, theme_key, background_color, text_color, accent_color,
              cover_piece_id)
  on public.capsule_revisions to authenticated;
grant select, insert, update, delete on public.capsule_revisions to service_role;

-- ---------------------------------------------------------------------------
-- Reusable predicates (SECURITY DEFINER, search_path=''). owns_capsule powers
-- ownership WITH CHECKs (incl. §5.3 cross-owner binding); the visibility
-- predicates power public reads for capsules/revisions/blocks (0009) and the
-- helper (0012).
-- ---------------------------------------------------------------------------

create function public.owns_capsule(capsule uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.capsules_v2 c
    where c.id = capsule and c.user_id = auth.uid()
  );
$$;

create function public.owns_revision(revision uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.capsule_revisions r
    where r.id = revision and public.owns_capsule(r.capsule_id)
  );
$$;

-- Owner-of + still a draft: draft-only write gate for blocks/placements (0009).
create function public.owns_draft_revision(revision uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.capsule_revisions r
    where r.id = revision
      and r.state = 'draft'
      and public.owns_capsule(r.capsule_id)
  );
$$;

-- A Capsule is public iff it is active, has a current published revision, and
-- its owner profile is published.
create function public.capsule_v2_is_public(capsule uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.capsules_v2 c
    join public.profiles pr on pr.id = c.user_id
    where c.id = capsule
      and c.status = 'active'
      and c.current_published_revision_id is not null
      and pr.is_published
  );
$$;

-- A revision is publicly readable iff it is the CURRENT published revision of a
-- public active Capsule whose owner profile is published.
create function public.published_revision_is_public(revision uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.capsules_v2 c
    join public.profiles pr on pr.id = c.user_id
    where c.current_published_revision_id = revision
      and c.status = 'active'
      and pr.is_published
  );
$$;

grant execute on function public.owns_capsule(uuid) to anon, authenticated, service_role;
grant execute on function public.owns_revision(uuid) to anon, authenticated, service_role;
grant execute on function public.owns_draft_revision(uuid) to anon, authenticated, service_role;
grant execute on function public.capsule_v2_is_public(uuid) to anon, authenticated, service_role;
grant execute on function public.published_revision_is_public(uuid)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- set_current_draft_revision: the ONLY client path that moves the draft
-- pointer. Validates owner + that the target is a draft of the SAME Capsule
-- (the composite FK proves same-Capsule but not state='draft', §4.6). Runs as
-- definer so it can write the pointer column clients cannot.
-- ---------------------------------------------------------------------------

create function public.set_current_draft_revision(
  p_capsule_id uuid,
  p_revision_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.owns_capsule(p_capsule_id) then
    raise exception 'not capsule owner' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.capsule_revisions r
    where r.id = p_revision_id
      and r.capsule_id = p_capsule_id
      and r.state = 'draft'
  ) then
    raise exception 'target revision is not a draft of this capsule'
      using errcode = '23514';
  end if;

  update public.capsules_v2
    set current_draft_revision_id = p_revision_id
    where id = p_capsule_id;
end;
$$;

revoke all on function public.set_current_draft_revision(uuid, uuid) from public;
grant execute on function public.set_current_draft_revision(uuid, uuid)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.capsules_v2 enable row level security;
alter table public.capsule_revisions enable row level security;

-- capsules_v2 --------------------------------------------------------------
create policy "capsules_v2_select" on public.capsules_v2
  for select to anon, authenticated
  using (
    user_id = (select auth.uid())
    or public.is_admin()
    or public.capsule_v2_is_public(id)
  );

-- Both pointers must be NULL at creation (they move only via RPC, §4.6).
create policy "capsules_v2_insert_own" on public.capsules_v2
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and current_draft_revision_id is null
    and current_published_revision_id is null
  );

-- Only `slug` is client-editable (grant allowlist); pointers/status are not.
create policy "capsules_v2_update_own" on public.capsules_v2
  for update to authenticated
  using (user_id = (select auth.uid()) and status = 'active')
  with check (user_id = (select auth.uid()));

create policy "capsules_v2_delete_own" on public.capsules_v2
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- capsule_revisions --------------------------------------------------------
create policy "capsule_revisions_select" on public.capsule_revisions
  for select to anon, authenticated
  using (
    public.owns_capsule(capsule_id)
    or public.is_admin()
    or public.published_revision_is_public(id)
  );

-- Draft-only insert; cross-owner cover binding forbidden (§5.3). state defaults
-- to 'draft' and published_at defaults NULL; the table CHECK blocks a stamped
-- draft even if a client supplies published_at.
create policy "capsule_revisions_insert_own" on public.capsule_revisions
  for insert to authenticated
  with check (
    public.owns_capsule(capsule_id)
    and state = 'draft'
    and (cover_piece_id is null or public.owns_piece(cover_piece_id))
  );

-- Draft-only update (published/archived rows have no matching policy → immutable
-- to clients). state/published_at are off the column allowlist regardless.
create policy "capsule_revisions_update_own" on public.capsule_revisions
  for update to authenticated
  using (public.owns_capsule(capsule_id) and state = 'draft')
  with check (
    public.owns_capsule(capsule_id)
    and state = 'draft'
    and (cover_piece_id is null or public.owns_piece(cover_piece_id))
  );

-- Only drafts are deletable by clients; published/archived are immutable.
create policy "capsule_revisions_delete_own" on public.capsule_revisions
  for delete to authenticated
  using (public.owns_capsule(capsule_id) and state = 'draft');

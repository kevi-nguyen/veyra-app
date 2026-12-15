-- Initial Veyra schema:
--   C1  visual_assets + post_assets join; no post_images table
--   C4  board_items is the single record of board contents and saves;
--       no saves / capsule_saves / board_posts tables
--   C6  capsules carry places/objects/music_ref (UI deferred)
--   C10 accent color lives only in profile_style_settings (palette added);
--       profiles has no profile_accent column
--   C11 boards have slugs
--   C13 capsules allow 1–12 assets (minimum enforced in app, not schema)
-- RLS is enabled on every table here (deny-all); policies land in step 4.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type public.content_visibility as enum ('public', 'private');

create type public.content_status as enum ('active', 'under_review', 'removed');

create type public.origin_type as enum (
  'original',
  'curated',
  'remix',
  'ai_generated',
  'unknown'
);

create type public.verification_level as enum (
  'self_labeled',
  'metadata_present',
  'captured_in_app',
  'credential_verified',
  'admin_verified'
);

-- Shared by board_items and profile_pinned_items so the two polymorphic
-- surfaces agree on type names. board_items restricts to a subset via CHECK
-- (boards cannot contain boards).
create type public.taste_object_type as enum (
  'visual_asset',
  'capsule',
  'board',
  'post'
);

create type public.report_target_type as enum (
  'post',
  'board',
  'user',
  'capsule',
  'asset'
);

create type public.report_status as enum (
  'open',
  'reviewed',
  'actioned',
  'dismissed'
);

create type public.prompt_type as enum ('capsule', 'board', 'card', 'text');

create type public.prompt_status as enum ('draft', 'active', 'archived');

create type public.prompt_response_type as enum (
  'capsule',
  'board',
  'post',
  'text'
);

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  -- Nullable until the post-signup username screen (step 5); lowercase-only
  -- so the unique constraint is case-insensitive.
  username text unique check (username ~ '^[a-z0-9][a-z0-9._]{2,29}$'),
  display_name text check (char_length(display_name) <= 50),
  bio text check (char_length(bio) <= 160),
  -- Storage path in the single private bucket, resolved via signed URLs
  -- (approval #3) — not a public URL.
  avatar_path text,
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.aesthetic_tags (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  category text not null,
  -- Manual "popular aesthetics first" ordering for onboarding (plan step 6).
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.user_aesthetic_tags (
  user_id uuid not null references public.profiles (id) on delete cascade,
  tag_id uuid not null references public.aesthetic_tags (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, tag_id)
);

create table public.visual_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  storage_path text not null unique,
  -- No public_url column: everything is served via signed URLs (approval #3).
  width integer,
  height integer,
  blur_hash text,
  origin_type public.origin_type not null default 'unknown',
  verification_level public.verification_level not null default 'self_labeled',
  source_url text,
  source_creator_name text,
  source_platform text,
  ai_tool text,
  -- ai_prompt is NOT here: RLS is row-level, so any public read of this row
  -- (asset_publicly_placed) would expose it. It lives in the owner-only
  -- visual_asset_ai_meta table below instead (plan step 10, "private by
  -- default").
  parent_asset_id uuid references public.visual_assets (id) on delete set null,
  -- FK constraints added below, after posts/capsules exist.
  parent_post_id uuid,
  parent_capsule_id uuid,
  status public.content_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Owner-only provenance metadata. ai_prompt can carry sensitive text and is
-- private by default; it is split out of visual_assets so a public asset read
-- (which RLS grants at the row level) can never leak it. RLS below is
-- owner + admin read, owner write only.
create table public.visual_asset_ai_meta (
  asset_id uuid primary key references public.visual_assets (id) on delete cascade,
  ai_prompt text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.capsules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  slug text not null check (slug ~ '^[a-z0-9-]+$'),
  description text,
  cover_asset_id uuid references public.visual_assets (id) on delete set null,
  visibility public.content_visibility not null default 'private',
  palette jsonb check (palette is null or jsonb_typeof(palette) = 'array'),
  -- C6: columns now, UI deferred past Milestone 1.
  places jsonb check (places is null or jsonb_typeof(places) = 'array'),
  objects jsonb check (objects is null or jsonb_typeof(objects) = 'array'),
  music_ref text,
  status public.content_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, slug)
);

create table public.capsule_assets (
  capsule_id uuid not null references public.capsules (id) on delete cascade,
  asset_id uuid not null references public.visual_assets (id) on delete cascade,
  position integer not null default 0,
  caption text,
  created_at timestamptz not null default now(),
  primary key (capsule_id, asset_id)
);

create table public.capsule_tags (
  capsule_id uuid not null references public.capsules (id) on delete cascade,
  tag_id uuid not null references public.aesthetic_tags (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (capsule_id, tag_id)
);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  caption text,
  visibility public.content_visibility not null default 'private',
  status public.content_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.post_assets (
  post_id uuid not null references public.posts (id) on delete cascade,
  asset_id uuid not null references public.visual_assets (id) on delete cascade,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (post_id, asset_id)
);

create table public.post_tags (
  post_id uuid not null references public.posts (id) on delete cascade,
  tag_id uuid not null references public.aesthetic_tags (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, tag_id)
);

create table public.boards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  -- C11: slug for the public URL scheme.
  slug text not null check (slug ~ '^[a-z0-9-]+$'),
  description text,
  cover_asset_id uuid references public.visual_assets (id) on delete set null,
  visibility public.content_visibility not null default 'private',
  status public.content_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, slug)
);

create table public.board_tags (
  board_id uuid not null references public.boards (id) on delete cascade,
  tag_id uuid not null references public.aesthetic_tags (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (board_id, tag_id)
);

-- C4/approval #1: the single canonical record of board contents AND saves.
-- object_id has no FK (polymorphic); integrity comes from the validation
-- trigger below plus cleanup triggers on the referenced tables.
create table public.board_items (
  board_id uuid not null references public.boards (id) on delete cascade,
  object_type public.taste_object_type not null
    check (object_type in ('visual_asset', 'capsule', 'post')),
  object_id uuid not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  -- Doubles as duplicate-save prevention.
  primary key (board_id, object_type, object_id)
);

create table public.likes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Posts-only in V0; polymorphic likes is a later migration if needed.
  post_id uuid not null references public.posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  following_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create table public.tag_follows (
  user_id uuid not null references public.profiles (id) on delete cascade,
  tag_id uuid not null references public.aesthetic_tags (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, tag_id)
);

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  -- Kept when the reporter deletes their account (moderation history).
  reporter_id uuid references public.profiles (id) on delete set null,
  -- C2: capsule and asset are reportable alongside post/board/user.
  target_type public.report_target_type not null,
  target_id uuid not null,
  reason text not null,
  details text,
  status public.report_status not null default 'open',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table public.profile_style_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  layout_preset text not null default 'gallery'
    check (layout_preset in ('gallery', 'moodboard', 'editorial', 'minimal', 'archive')),
  accent_color text,
  theme_name text,
  background_style text not null default 'plain'
    check (background_style in ('plain', 'paper', 'soft_gradient')),
  visual_density text not null default 'standard'
    check (visual_density in ('calm', 'standard', 'dense')),
  section_order jsonb
    check (section_order is null or jsonb_typeof(section_order) = 'array'),
  share_card_style text not null default 'minimal'
    check (share_card_style in ('minimal', 'editorial', 'moodboard')),
  -- C10: single source of truth for the profile palette.
  palette jsonb check (palette is null or jsonb_typeof(palette) = 'array'),
  cover_asset_id uuid references public.visual_assets (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.profile_pinned_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_type public.taste_object_type not null,
  item_id uuid not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, item_type, item_id)
);

-- Approval #5: prompts schema now, all prompt UI deferred.
create table public.prompts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  prompt_type public.prompt_type not null,
  starts_at timestamptz,
  ends_at timestamptz,
  status public.prompt_status not null default 'draft',
  created_at timestamptz not null default now()
);

create table public.prompt_responses (
  id uuid primary key default gen_random_uuid(),
  prompt_id uuid not null references public.prompts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  response_type public.prompt_response_type not null,
  capsule_id uuid references public.capsules (id) on delete cascade,
  board_id uuid references public.boards (id) on delete cascade,
  post_id uuid references public.posts (id) on delete cascade,
  text_response text,
  visibility public.content_visibility not null default 'private',
  created_at timestamptz not null default now(),
  -- Exactly one response field, and it must match response_type: the linked
  -- field is set and the other three are null (no mixed/inconsistent rows).
  check (
    case response_type
      when 'capsule' then
        capsule_id is not null
        and board_id is null and post_id is null and text_response is null
      when 'board' then
        board_id is not null
        and capsule_id is null and post_id is null and text_response is null
      when 'post' then
        post_id is not null
        and capsule_id is null and board_id is null and text_response is null
      when 'text' then
        text_response is not null
        and capsule_id is null and board_id is null and post_id is null
    end
  )
);

-- Cross-table FKs deferred until both sides exist.
alter table public.visual_assets
  add constraint visual_assets_parent_post_id_fkey
    foreign key (parent_post_id) references public.posts (id) on delete set null,
  add constraint visual_assets_parent_capsule_id_fkey
    foreign key (parent_capsule_id) references public.capsules (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------

create index visual_assets_user_id_idx on public.visual_assets (user_id);
create index capsules_user_id_idx on public.capsules (user_id);
-- Explore feed 14a: public active capsules by recency.
create index capsules_public_recent_idx on public.capsules (created_at desc)
  where visibility = 'public' and status = 'active';
create index capsule_assets_asset_id_idx on public.capsule_assets (asset_id);
create index capsule_tags_tag_id_idx on public.capsule_tags (tag_id);
create index posts_user_id_idx on public.posts (user_id);
create index posts_public_recent_idx on public.posts (created_at desc)
  where visibility = 'public' and status = 'active';
create index post_assets_asset_id_idx on public.post_assets (asset_id);
create index post_tags_tag_id_idx on public.post_tags (tag_id);
create index boards_user_id_idx on public.boards (user_id);
create index board_tags_tag_id_idx on public.board_tags (tag_id);
-- Reverse lookup: save counts for feed ranking + cleanup triggers.
create index board_items_object_idx on public.board_items (object_type, object_id);
create index likes_post_id_idx on public.likes (post_id);
create index follows_following_id_idx on public.follows (following_id);
create index tag_follows_tag_id_idx on public.tag_follows (tag_id);
create index blocks_blocked_id_idx on public.blocks (blocked_id);
create index user_aesthetic_tags_tag_id_idx on public.user_aesthetic_tags (tag_id);
create index reports_status_idx on public.reports (status);
create index profile_pinned_items_item_idx on public.profile_pinned_items (item_type, item_id);
create index prompt_responses_prompt_id_idx on public.prompt_responses (prompt_id);
create index prompt_responses_user_id_idx on public.prompt_responses (user_id);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

create function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.visual_assets
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.visual_asset_ai_meta
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.capsules
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.posts
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.boards
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.profile_style_settings
  for each row execute function public.set_updated_at();

-- Every auth user gets a profile row plus default style settings. Username /
-- display name may arrive in signup metadata (step 5 collects them post-signup
-- otherwise).
create function public.handle_new_user()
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
  insert into public.profile_style_settings (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- board_items.object_id has no FK, so validate on write: the referenced
-- object must exist, be active, and be public or belong to the board owner.
-- SECURITY DEFINER so visibility checks are not filtered by the caller's RLS.
create function public.validate_board_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  board_owner uuid;
  ok boolean := false;
begin
  select user_id into board_owner from public.boards where id = new.board_id;

  if new.object_type = 'capsule' then
    select exists (
      select 1 from public.capsules c
      where c.id = new.object_id
        and c.status = 'active'
        and (c.visibility = 'public' or c.user_id = board_owner)
    ) into ok;
  elsif new.object_type = 'post' then
    select exists (
      select 1 from public.posts p
      where p.id = new.object_id
        and p.status = 'active'
        and (p.visibility = 'public' or p.user_id = board_owner)
    ) into ok;
  elsif new.object_type = 'visual_asset' then
    -- Assets have no visibility of their own: an asset is public when it
    -- appears in a public active capsule or post.
    select exists (
      select 1 from public.visual_assets a
      where a.id = new.object_id
        and a.status = 'active'
        and (
          a.user_id = board_owner
          or exists (
            select 1
            from public.capsule_assets ca
            join public.capsules c on c.id = ca.capsule_id
            where ca.asset_id = a.id
              and c.visibility = 'public'
              and c.status = 'active'
          )
          or exists (
            select 1
            from public.post_assets pa
            join public.posts p on p.id = pa.post_id
            where pa.asset_id = a.id
              and p.visibility = 'public'
              and p.status = 'active'
          )
        )
    ) into ok;
  end if;

  if not ok then
    raise exception 'board_items: referenced % % does not exist or is not accessible',
      new.object_type, new.object_id
      using errcode = '23503';
  end if;

  return new;
end;
$$;

create trigger validate_board_item
  before insert or update of object_type, object_id on public.board_items
  for each row execute function public.validate_board_item();

-- Deleting a capsule/post/asset/board removes rows that reference it
-- polymorphically (plan step 3: trigger cleanup over dangling rows).
create function public.cleanup_polymorphic_refs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.board_items
  where object_type = tg_argv[0]::public.taste_object_type
    and object_id = old.id;
  delete from public.profile_pinned_items
  where item_type = tg_argv[0]::public.taste_object_type
    and item_id = old.id;
  return old;
end;
$$;

create trigger cleanup_polymorphic_refs after delete on public.capsules
  for each row execute function public.cleanup_polymorphic_refs('capsule');
create trigger cleanup_polymorphic_refs after delete on public.posts
  for each row execute function public.cleanup_polymorphic_refs('post');
create trigger cleanup_polymorphic_refs after delete on public.visual_assets
  for each row execute function public.cleanup_polymorphic_refs('visual_asset');
create trigger cleanup_polymorphic_refs after delete on public.boards
  for each row execute function public.cleanup_polymorphic_refs('board');

-- ---------------------------------------------------------------------------
-- Grants. This Postgres image ships tightened default privileges: API roles
-- get no DML on newly created tables, so grants are explicit per migration.
-- Grants open the tables to the API; RLS (below + step 4 policies) gates the
-- rows. anon is read-only — it only ever serves public web pages under RLS.
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on all tables in schema public
  to authenticated, service_role;
grant select on all tables in schema public to anon;

-- ---------------------------------------------------------------------------
-- Row-Level Security: enabled everywhere, deny-all until step 4 policies.
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.aesthetic_tags enable row level security;
alter table public.user_aesthetic_tags enable row level security;
alter table public.visual_assets enable row level security;
alter table public.visual_asset_ai_meta enable row level security;
alter table public.capsules enable row level security;
alter table public.capsule_assets enable row level security;
alter table public.capsule_tags enable row level security;
alter table public.posts enable row level security;
alter table public.post_assets enable row level security;
alter table public.post_tags enable row level security;
alter table public.boards enable row level security;
alter table public.board_tags enable row level security;
alter table public.board_items enable row level security;
alter table public.likes enable row level security;
alter table public.follows enable row level security;
alter table public.tag_follows enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;
alter table public.profile_style_settings enable row level security;
alter table public.profile_pinned_items enable row level security;
alter table public.prompts enable row level security;
alter table public.prompt_responses enable row level security;

-- Add World publication and presentation fields to profiles.
--
-- This migration:
--   * adds publication + editorial columns to profiles. The public-read policy
--     is NOT flipped to require is_published — that is P5. Adding the column
--     only keeps every existing public profile visible on the still-live old
--     public web (§3.1 / map row 69).
--   * closes the self-publish path: is_published / published_at are made
--     NON-client-writable. profiles already carries a table-level UPDATE grant
--     to `authenticated` (0001); in Postgres a column-level REVOKE does NOT
--     override a table-level grant, so we REVOKE UPDATE ON TABLE first, then
--     GRANT UPDATE on an explicit allowlist that omits is_published/published_at
--     (§4.1/§5.1). The allowlist is exactly the columns the old app already
--     writes (verified against call sites) plus the two new editorial fields.
--   * adds the narrow username-availability RPC (§7.1).

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column is_published boolean not null default false,
  add column world_title text
    check (world_title is null or char_length(world_title) <= 80),
  add column manifesto text
    check (manifesto is null or char_length(manifesto) <= 240),
  add column published_at timestamptz;

-- Discovery of published worlds by recency (partial: only published rows).
create index profiles_published_at_idx on public.profiles (published_at desc)
  where is_published;

-- ---------------------------------------------------------------------------
-- Publication columns are RPC/service-only. A bare `revoke update (col)` would
-- NOT remove the column while the table-level UPDATE grant from 0001 stands, so
-- revoke UPDATE at the table level first, then re-grant the safe column
-- allowlist. is_published / published_at / id / created_at / updated_at are
-- intentionally omitted. updated_at is maintained by the set_updated_at
-- BEFORE-UPDATE trigger (trigger context — needs no client column grant).
-- service_role keeps its full 0001 grant (the P5 publication RPC runs as
-- definer / service).
-- ---------------------------------------------------------------------------

revoke update on table public.profiles from authenticated;
grant update (username, display_name, bio, avatar_path, onboarding_completed_at,
              world_title, manifesto)
  on table public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- username_available: returns only a boolean, never enumerates rows, so
-- unpublished identities are not discoverable (§7.1).
-- ---------------------------------------------------------------------------

create function public.username_available(candidate text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.profiles p
    where p.username = lower(candidate)
  );
$$;

revoke all on function public.username_available(text) from public;
grant execute on function public.username_available(text)
  to anon, authenticated, service_role;

-- Add service-role commands for the media cleanup worker.
--
-- Two SECURITY DEFINER functions, granted to service_role ONLY (the worker's
-- role; media_cleanup_jobs already has no client access, 0011/§5.2):
--   * asset_is_orphaned — the safe-to-delete decision. During old/new-domain
--     coexistence a visual_asset may be shared with an OLD-domain post/capsule
--     whose FK is `on delete cascade` — deleting such an asset would silently
--     corrupt that content. So the worker never deletes an asset this predicate
--     reports as still referenced.
--   * claim_media_cleanup_jobs — atomically claim a batch of pending jobs with
--     FOR UPDATE SKIP LOCKED so overlapping worker invocations never process the
--     same job twice.
--
-- At P7, when the old domain is dropped, asset_is_orphaned simplifies to the
-- image_pieces check alone; the old-domain references below are removed there.

-- ---------------------------------------------------------------------------
-- asset_is_orphaned: true iff NO live row still uses the asset. Checks every
-- table whose FK would either lose data (cascade) or silently drop a cover
-- (set null) on asset deletion, PLUS remix lineage: a child asset's
-- parent_asset_id points here (set null), so deleting a parent that still has
-- remix children would silently sever their provenance chain — the plan
-- requires preserving parent-asset lineage, so a referenced parent is NOT an
-- orphan. visual_asset_ai_meta (the asset's own metadata, cascade) is the one
-- reference deliberately excluded: it is the asset's data, not a separate use.
-- ---------------------------------------------------------------------------

create function public.asset_is_orphaned(p_asset uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not (
    exists (select 1 from public.image_pieces where asset_id = p_asset)
    or exists (select 1 from public.capsule_assets where asset_id = p_asset)
    or exists (select 1 from public.post_assets where asset_id = p_asset)
    or exists (select 1 from public.capsules where cover_asset_id = p_asset)
    or exists (select 1 from public.boards where cover_asset_id = p_asset)
    or exists (select 1 from public.profile_style_settings where cover_asset_id = p_asset)
    or exists (select 1 from public.visual_assets where parent_asset_id = p_asset)
  );
$$;

revoke all on function public.asset_is_orphaned(uuid) from public;
grant execute on function public.asset_is_orphaned(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- claim_media_cleanup_jobs: move up to p_limit eligible jobs (under the retry
-- cap) to 'processing', stamp the lease (claimed_at), and return them, skipping
-- rows another worker already locked. Eligible = a fresh 'pending' job OR a
-- 'processing' job whose lease has expired (its worker died mid-job without
-- marking it done/failed) — without this reclaim a crashed worker would strand
-- the job in 'processing' forever. The lease timeout (5 min) comfortably
-- exceeds a single job's storage+DB delete; the worker then marks each job done
-- or failed. Service-role only.
-- ---------------------------------------------------------------------------

create function public.claim_media_cleanup_jobs(
  p_limit integer default 50,
  p_lease_timeout interval default interval '5 minutes'
)
returns setof public.media_cleanup_jobs
language sql
security definer
set search_path = ''
as $$
  update public.media_cleanup_jobs j
    set state = 'processing',
        claimed_at = now()
    where j.id in (
      select c.id
      from public.media_cleanup_jobs c
      where c.attempts < 5
        and (
          c.state = 'pending'
          or (c.state = 'processing' and c.claimed_at < now() - p_lease_timeout)
        )
      order by c.created_at asc
      limit p_limit
      for update skip locked
    )
    returning j.*;
$$;

revoke all on function public.claim_media_cleanup_jobs(integer, interval) from public;
grant execute on function public.claim_media_cleanup_jobs(integer, interval) to service_role;

-- ---------------------------------------------------------------------------
-- list_import_orphans: the caller's own uploaded assets that no live row uses
-- (same predicate as asset_is_orphaned, owner-scoped). A Studio import that
-- uploads the visual_asset but then fails create_image_piece leaves exactly
-- such a row — with no image_pieces binding the 0011 enqueue trigger never
-- fires, so nothing else would ever reclaim it. This lets the client rediscover
-- those stranded uploads after an app restart and offer a one-tap finish
-- (create_image_piece is idempotent). authenticated-callable; RLS is enforced
-- by the auth.uid() filter (definer bypasses it, so we scope explicitly).
-- ---------------------------------------------------------------------------

create function public.list_import_orphans(p_limit integer default 20)
returns setof public.visual_assets
language sql
stable
security definer
set search_path = ''
as $$
  select a.*
  from public.visual_assets a
  where a.user_id = auth.uid()
    and public.asset_is_orphaned(a.id)
  order by a.created_at desc
  limit p_limit;
$$;

revoke all on function public.list_import_orphans(integer) from public;
grant execute on function public.list_import_orphans(integer) to authenticated, service_role;

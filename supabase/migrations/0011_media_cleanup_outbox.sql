-- Add the media cleanup outbox.
--
-- SERVICE/WORKER-ONLY, and deliberately EXEMPT from the generic owner/admin
-- all-access rule (§5.2): a client that could insert/alter a row here could
-- inject an arbitrary storage_path for the worker to delete. So RLS is ON with
-- NO client policy and NO grants to anon/authenticated — clients can neither
-- read job state nor write rows. `owner_id` is bookkeeping, never an
-- access-control key. Rows are written ONLY by the SECURITY DEFINER enqueue
-- trigger; the worker (P3) drains under the service role.
--
-- This outbox is NOT the account-deletion purge — that keeps its separate
-- idempotent folder-prefix delete (map §5F).

create table public.media_cleanup_jobs (
  id uuid primary key default gen_random_uuid(),
  -- Non-cascading on purpose: the job must survive the profile cascade so the
  -- storage object is still purged after the owner is gone.
  owner_id uuid,
  asset_id uuid,
  piece_id uuid,
  storage_path text,
  state text not null default 'pending'
    check (state in ('pending', 'processing', 'done', 'failed')),
  attempts integer not null default 0,
  last_error text,
  -- Lease stamp: set when a worker claims the job into 'processing'. A worker
  -- that dies mid-job leaves the row 'processing' forever, so claim_media_-
  -- cleanup_jobs (0014) reclaims a 'processing' job whose lease is older than
  -- its timeout. NULL for pending/done/failed rows.
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index media_cleanup_jobs_pending_idx
  on public.media_cleanup_jobs (created_at)
  where state = 'pending';

-- RLS on, but NO policy and NO client grants → clients get nothing (their 0001
-- blanket grants do not cover this later table; we simply never grant it).
alter table public.media_cleanup_jobs enable row level security;
grant select, insert, update, delete on public.media_cleanup_jobs to service_role;

-- ---------------------------------------------------------------------------
-- Enqueue trigger. Fires inside the piece cascade delete (image_pieces is
-- removed when its Piece is deleted). SECURITY DEFINER so it can write the
-- outbox that clients cannot touch; it captures the storage_path from the still
-- present visual_asset. The worker decides whether the object is actually
-- unreferenced before deleting (idempotent, P3).
-- ---------------------------------------------------------------------------

create function public.enqueue_media_cleanup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_path text;
  v_owner uuid;
begin
  select a.storage_path, a.user_id
    into v_path, v_owner
  from public.visual_assets a
  where a.id = old.asset_id;

  insert into public.media_cleanup_jobs (owner_id, asset_id, piece_id, storage_path)
  values (v_owner, old.asset_id, old.piece_id, v_path);

  return old;
end;
$$;

create trigger enqueue_media_cleanup
  before delete on public.image_pieces
  for each row execute function public.enqueue_media_cleanup();

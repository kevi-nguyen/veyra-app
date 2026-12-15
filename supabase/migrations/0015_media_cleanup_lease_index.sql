-- Index stale media-cleanup leases for reclaim.
--
-- claim_media_cleanup_jobs takes two branches (0014 §reclaim):
--   * fresh pending jobs        → already served by media_cleanup_jobs_pending_idx (0011);
--   * 'processing' jobs whose lease (claimed_at) has expired → previously unindexed.
-- Under real backlog the reclaim branch would scan every live 'processing' row.
-- This partial index over just the (few) 'processing' rows, keyed by claimed_at,
-- lets the lease-expiry filter (claimed_at < now() - timeout) use an index range.
-- It mirrors the pending index: narrow predicate, one relevant column.

create index media_cleanup_jobs_processing_lease_idx
  on public.media_cleanup_jobs (claimed_at)
  where state = 'processing';

-- Media cleanup database contracts.
--
-- Validates everything the media-cleanup-worker Edge Function relies on, without
-- the Deno runtime:
--   * the 0011 enqueue trigger captures a pending job on image_piece deletion;
--   * asset_is_orphaned (0014) is true only when NO live row still uses the asset
--     (a cover reference keeps it non-orphaned → the worker won't delete it);
--   * claim_media_cleanup_jobs (0014) atomically claims pending jobs, respects
--     the retry cap, and a re-claim returns nothing;
--   * both support functions are service-role only (authenticated/anon rejected);
--   * resolving an orphan job deletes the asset (worker's DB effect).
--
-- Fixture UUIDs:
--   user A       aaaaaaaa-0000-4000-8000-000000000001
--   assetOrphan  ...a101   (wrapped by pieceOrphan, then freed)
--   assetShared  ...a102   (wrapped by pieceShared and parent of a live remix)

begin;

create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to anon, authenticated;
grant execute on all functions in schema extensions to anon, authenticated;

create function pg_temp.become_user(uid uuid) returns void
language plpgsql as $fn$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$fn$;

create function pg_temp.become_anon() returns void
language plpgsql as $fn$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
end;
$fn$;

create function pg_temp.become_service_role() returns void
language plpgsql as $fn$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('role', 'service_role', true);
end;
$fn$;

create function pg_temp.become_postgres() returns void
language plpgsql as $fn$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end;
$fn$;

-- Fixtures (as postgres).
insert into auth.users (instance_id, id, aud, role, email)
values ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'p3c-a@test.local');

insert into public.visual_assets (id, user_id, storage_path) values
  ('00000000-0000-4000-8000-00000000a101', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001/orphan.jpg'),
  ('00000000-0000-4000-8000-00000000a102', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001/shared.jpg');
insert into public.visual_assets (id, user_id, storage_path, parent_asset_id) values
  ('00000000-0000-4000-8000-00000000a103', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001/shared-remix.jpg', '00000000-0000-4000-8000-00000000a102');

insert into public.pieces (id, user_id) values
  ('00000000-0000-4000-8000-00000000a201', 'aaaaaaaa-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-00000000a202', 'aaaaaaaa-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-00000000a203', 'aaaaaaaa-0000-4000-8000-000000000001');

insert into public.image_pieces (piece_id, asset_id) values
  ('00000000-0000-4000-8000-00000000a201', '00000000-0000-4000-8000-00000000a101'),
  ('00000000-0000-4000-8000-00000000a202', '00000000-0000-4000-8000-00000000a102'),
  ('00000000-0000-4000-8000-00000000a203', '00000000-0000-4000-8000-00000000a103');

select * from no_plan();

-- ===========================================================================
-- Enqueue trigger fires on image_piece deletion (via Piece delete cascade).
-- ===========================================================================

-- Self-isolate: the outbox is intentionally NON-cascading, so real account
-- Deletions from another test can leave surviving rows in this table.
-- This test asserts GLOBAL pending/processing counts, so clear the table for a
-- clean view. It runs inside the test's begin/rollback, so any ambient rows are
-- restored when the transaction rolls back — nothing is permanently deleted.
delete from public.media_cleanup_jobs;

delete from public.pieces where id = '00000000-0000-4000-8000-00000000a201';
delete from public.pieces where id = '00000000-0000-4000-8000-00000000a202';

select is(
  (select count(*)::int from public.media_cleanup_jobs where state = 'pending'),
  2, 'two pending cleanup jobs enqueued (one per deleted Piece)');
select is(
  (select count(*)::int from public.media_cleanup_jobs
     where piece_id = '00000000-0000-4000-8000-00000000a201'
       and asset_id = '00000000-0000-4000-8000-00000000a101'
       and storage_path = 'aaaaaaaa-0000-4000-8000-000000000001/orphan.jpg'),
  1, 'enqueue captured asset_id + piece_id + storage_path for the orphan Piece');

-- ===========================================================================
-- asset_is_orphaned: true only when nothing live still uses the asset.
-- ===========================================================================

select is(public.asset_is_orphaned('00000000-0000-4000-8000-00000000a101'), true,
  'freed asset (no remaining reference) is orphaned');
select is(public.asset_is_orphaned('00000000-0000-4000-8000-00000000a102'), false,
  'asset with live remix lineage is NOT orphaned (worker must keep it)');

-- ===========================================================================
-- Grant boundary: the support functions are service-role only.
-- ===========================================================================

select pg_temp.become_user('aaaaaaaa-0000-4000-8000-000000000001');
select throws_ok($$
  select public.asset_is_orphaned('00000000-0000-4000-8000-00000000a101')
$$, '42501', null, 'authenticated cannot call asset_is_orphaned');
select throws_ok($$
  select public.claim_media_cleanup_jobs(10)
$$, '42501', null, 'authenticated cannot call claim_media_cleanup_jobs');

select pg_temp.become_anon();
select throws_ok($$
  select public.claim_media_cleanup_jobs(10)
$$, '42501', null, 'anon cannot call claim_media_cleanup_jobs');

-- ===========================================================================
-- Retry cap + atomic claim.
-- ===========================================================================

-- An over-cap job (attempts = 5) must be skipped by the claimer.
select pg_temp.become_postgres();
insert into public.media_cleanup_jobs (asset_id, storage_path, state, attempts)
  values (null, 'aaaaaaaa-0000-4000-8000-000000000001/stuck.jpg', 'pending', 5);

select pg_temp.become_service_role();
select is(
  (select count(*)::int from public.claim_media_cleanup_jobs(50)),
  2, 'claim takes the two under-cap pending jobs, not the over-cap one');
select is(
  (select count(*)::int from public.claim_media_cleanup_jobs(50)),
  0, 're-claim returns nothing (the two are now processing)');

select pg_temp.become_postgres();
select is(
  (select state from public.media_cleanup_jobs where attempts = 5),
  'pending', 'over-cap job left pending (never claimed)');
select is(
  (select count(*)::int from public.media_cleanup_jobs where state = 'processing'),
  2, 'exactly the two claimed jobs are processing');

-- ===========================================================================
-- Lease reclaim: a job stranded in 'processing' by a dead worker is reclaimed
-- once its lease expires; a freshly-leased one is not.
-- ===========================================================================

select pg_temp.become_service_role();
select is(
  (select count(*)::int from public.claim_media_cleanup_jobs(50)),
  0, 'a freshly-leased processing job is not reclaimed');

-- Simulate the worker dying mid-job: age the lease past the timeout.
select pg_temp.become_postgres();
update public.media_cleanup_jobs
  set claimed_at = now() - interval '10 minutes'
  where state = 'processing';

select pg_temp.become_service_role();
select is(
  (select count(*)::int from public.claim_media_cleanup_jobs(50)),
  2, 'a processing job whose lease expired is reclaimed');

select pg_temp.become_postgres();
select is(
  (select count(*)::int from public.media_cleanup_jobs
     where state = 'processing' and claimed_at > now() - interval '1 minute'),
  2, 'reclaim refreshed the lease on both jobs');

-- ===========================================================================
-- Worker DB effect: resolving the orphan job deletes the asset (+ its ai_meta),
-- while the shared asset is preserved.
-- ===========================================================================

delete from public.visual_assets where id = '00000000-0000-4000-8000-00000000a101';
update public.media_cleanup_jobs set state = 'done', completed_at = now()
  where asset_id = '00000000-0000-4000-8000-00000000a101';
-- Non-orphan job is a no-op completion.
update public.media_cleanup_jobs set state = 'done', completed_at = now()
  where asset_id = '00000000-0000-4000-8000-00000000a102';

select is(
  (select count(*)::int from public.visual_assets where id = '00000000-0000-4000-8000-00000000a101'),
  0, 'orphan asset deleted by the resolve step');
select is(
  (select count(*)::int from public.visual_assets where id = '00000000-0000-4000-8000-00000000a102'),
  1, 'shared asset preserved (worker left it because it was not orphaned)');

-- ===========================================================================
-- Remix lineage + import-orphan recovery: a parent asset with a live remix
-- child is NOT an orphan (deleting it would sever the child's provenance);
-- list_import_orphans returns only the caller's own fully-unreferenced uploads
-- (the Studio import-recovery path for a failed create_image_piece).
-- ===========================================================================

select pg_temp.become_postgres();
insert into public.visual_assets (id, user_id, storage_path) values
  ('00000000-0000-4000-8000-00000000a301', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001/parent.jpg'),
  ('00000000-0000-4000-8000-00000000a401', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001/lonely.jpg');
insert into public.visual_assets (id, user_id, storage_path, parent_asset_id) values
  ('00000000-0000-4000-8000-00000000a302', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001/child.jpg', '00000000-0000-4000-8000-00000000a301');

select is(public.asset_is_orphaned('00000000-0000-4000-8000-00000000a301'), false,
  'a parent asset with a live remix child is NOT orphaned (lineage preserved)');
select is(public.asset_is_orphaned('00000000-0000-4000-8000-00000000a302'), true,
  'the unreferenced remix child is itself orphaned');
select is(public.asset_is_orphaned('00000000-0000-4000-8000-00000000a401'), true,
  'a fully-unreferenced upload is orphaned');

-- A second user's orphan must never surface for user A.
insert into auth.users (instance_id, id, aud, role, email)
values ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'p3c-b@test.local');
insert into public.visual_assets (id, user_id, storage_path) values
  ('00000000-0000-4000-8000-00000000b501', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001/other.jpg');

select pg_temp.become_user('aaaaaaaa-0000-4000-8000-000000000001');
-- A owns: a102 (cover ref), a301 (parent ref), a302 (orphan), a401 (orphan).
select is(
  (select count(*)::int from public.list_import_orphans(50)),
  2, 'list_import_orphans returns only A''s fully-unreferenced assets');
select is(
  (select bool_and(id in (
     '00000000-0000-4000-8000-00000000a302',
     '00000000-0000-4000-8000-00000000a401'))
   from public.list_import_orphans(50)),
  true, 'the returned orphans are exactly a302 and a401 (no referenced or other-user assets)');

select throws_ok(
  $$insert into public.visual_assets (user_id, storage_path)
    values ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001/avatar.jpg')$$,
  '23514', null, 'owner cannot register an asset in another account folder');
select throws_ok(
  $$update public.visual_assets set storage_path = 'bbbbbbbb-0000-4000-8000-000000000001/avatar.jpg'
    where id = '00000000-0000-4000-8000-00000000a401'$$,
  '23514', null, 'owner cannot bind an asset to another account folder');
select throws_ok(
  $$select * from public.account_media_batch('aaaaaaaa-0000-4000-8000-000000000001')$$,
  '42501', null, 'regular users cannot enumerate private storage through account deletion');

select pg_temp.become_postgres();
insert into storage.objects (bucket_id, name) values
  ('media', 'aaaaaaaa-0000-4000-8000-000000000001/nested/deeper/owned.jpg'),
  ('media', 'bbbbbbbb-0000-4000-8000-000000000001/unrelated.jpg');
select pg_temp.become_service_role();
select results_eq(
  $$select name from public.account_media_batch('aaaaaaaa-0000-4000-8000-000000000001')$$,
  $$values ('aaaaaaaa-0000-4000-8000-000000000001/nested/deeper/owned.jpg'::text)$$,
  'account cleanup includes nested objects only in the requested account');

select * from finish();
rollback;

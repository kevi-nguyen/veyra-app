-- Capsule composition RLS contracts.
-- Run with: supabase test db  (local stack up; migrations applied via db reset).
--
-- Self-contained: own transaction + rollback, own fixtures, own pgTAP plan —
-- does NOT touch the 90-test rls_tests.sql. Proves, in isolation (no media_select
-- switch — that is P5), the P2 authorization model:
--   * cross-owner FK binding is rejected on every user-settable FK (§5.3);
--   * a client cannot self-publish or set publication columns/pointers (§5.1);
--   * the composite pointer FK forbids cross-Capsule references (§4.6);
--   * set_current_draft_revision validates owner + draft target (§4.6);
--   * media_cleanup_jobs has no client access (§5.2);
--   * NOT NULL / defaults behave as specified (§4.6/§4.7);
--   * a seeded published composition is anon-readable; drafts/unpublished/
--     private Pieces are not; composed_asset_is_public is true only for the
--     published placement (§14.4).
--
-- Fixture UUIDs:
--   user A (published)   aaaaaaaa-0000-4000-8000-000000000001
--   user B (unpublished) bbbbbbbb-0000-4000-8000-000000000002
--   admin C              cccccccc-0000-4000-8000-000000000003
--   assetA_pub  ...a101   assetA_priv ...a102   assetB ...b101
--   pieceA_pub  ...a201   pieceA_priv ...a202
--   pieceB_bound ...b201  pieceB_free ...b202  (B piece with no image binding)
--   capsuleA ...a301  capsuleA2 ...a302 (no revisions)  capsuleB ...b301
--   revA_pub ...a401  revA_draft ...a402  revB_draft ...b401
--   blockA_pub ...a501  blockA_draft ...a502  blockB_draft ...b501

begin;

create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to anon, authenticated;
grant execute on all functions in schema extensions to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Impersonation helpers (temp schema; gone on rollback).
-- ---------------------------------------------------------------------------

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

create function pg_temp.become_postgres() returns void
language plpgsql as $fn$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres; the auth trigger creates profiles + style settings).
-- ---------------------------------------------------------------------------

insert into auth.users (instance_id, id, aud, role, email)
values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'p2-a@test.local'),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'p2-b@test.local'),
  ('00000000-0000-0000-0000-000000000000', 'cccccccc-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'p2-c@test.local');

insert into public.app_admins (user_id)
values ('cccccccc-0000-4000-8000-000000000003');

-- A is a published world; B is not.
update public.profiles
  set username = 'p2usera', is_published = true, published_at = now()
  where id = 'aaaaaaaa-0000-4000-8000-000000000001';
update public.profiles
  set username = 'p2userb'
  where id = 'bbbbbbbb-0000-4000-8000-000000000002';

-- Assets
insert into public.visual_assets (id, user_id, storage_path) values
  ('00000000-0000-4000-8000-00000000a101', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001/a-pub.jpg'),
  ('00000000-0000-4000-8000-00000000a102', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001/a-priv.jpg'),
  ('00000000-0000-4000-8000-00000000b101', 'bbbbbbbb-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002/b-priv.jpg');

-- Pieces (+ image bindings; pieceB_free intentionally unbound)
insert into public.pieces (id, user_id) values
  ('00000000-0000-4000-8000-00000000a201', 'aaaaaaaa-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-00000000a202', 'aaaaaaaa-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-00000000b201', 'bbbbbbbb-0000-4000-8000-000000000002'),
  ('00000000-0000-4000-8000-00000000b202', 'bbbbbbbb-0000-4000-8000-000000000002');

insert into public.image_pieces (piece_id, asset_id) values
  ('00000000-0000-4000-8000-00000000a201', '00000000-0000-4000-8000-00000000a101'),
  ('00000000-0000-4000-8000-00000000a202', '00000000-0000-4000-8000-00000000a102'),
  ('00000000-0000-4000-8000-00000000b201', '00000000-0000-4000-8000-00000000b101');

-- Capsules (capsuleA2 has no revisions; used for edge inserts)
insert into public.capsules (id, user_id, slug) values
  ('00000000-0000-4000-8000-00000000a301', 'aaaaaaaa-0000-4000-8000-000000000001', 'a-capsule'),
  ('00000000-0000-4000-8000-00000000a302', 'aaaaaaaa-0000-4000-8000-000000000001', 'a-capsule-2'),
  ('00000000-0000-4000-8000-00000000b301', 'bbbbbbbb-0000-4000-8000-000000000002', 'b-capsule');

-- Revisions: A has a published + a draft; B has a draft only.
insert into public.capsule_revisions (id, capsule_id, revision_number, state, title, published_at) values
  ('00000000-0000-4000-8000-00000000a401', '00000000-0000-4000-8000-00000000a301', 1, 'published', 'A Published', now()),
  ('00000000-0000-4000-8000-00000000a402', '00000000-0000-4000-8000-00000000a301', 2, 'draft', 'A Draft', null),
  ('00000000-0000-4000-8000-00000000b401', '00000000-0000-4000-8000-00000000b301', 1, 'draft', 'B Draft', null);

-- Point capsuleA at its published revision (draft pointer left null on purpose;
-- the RPC happy-path test sets it).
update public.capsules
  set current_published_revision_id = '00000000-0000-4000-8000-00000000a401'
  where id = '00000000-0000-4000-8000-00000000a301';

-- Blocks + placements
insert into public.capsule_blocks (id, revision_id, block_type, position) values
  ('00000000-0000-4000-8000-00000000a501', '00000000-0000-4000-8000-00000000a401', 'hero', 0),
  ('00000000-0000-4000-8000-00000000a502', '00000000-0000-4000-8000-00000000a402', 'hero', 0),
  ('00000000-0000-4000-8000-00000000b501', '00000000-0000-4000-8000-00000000b401', 'hero', 0);

insert into public.capsule_block_pieces (block_id, piece_id, position) values
  ('00000000-0000-4000-8000-00000000a501', '00000000-0000-4000-8000-00000000a201', 0),  -- published → pieceA_pub public
  ('00000000-0000-4000-8000-00000000a502', '00000000-0000-4000-8000-00000000a202', 0);  -- draft only → pieceA_priv private

-- World + profile capsules for A
update public.world_settings
  set cover_piece_id = '00000000-0000-4000-8000-00000000a201'
  where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
insert into public.profile_capsules (user_id, capsule_id, position, is_visible)
  values ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000a301', 0, true);

select * from no_plan();

-- ===========================================================================
-- Section 1 — Cross-owner FK binding rejected (B is the attacker) (§5.3)
-- ===========================================================================

select pg_temp.become_user('bbbbbbbb-0000-4000-8000-000000000002');

-- (a) bind B's free Piece to A's private asset → highest-severity leak vector.
select throws_ok($$
  insert into public.image_pieces (piece_id, asset_id)
  values ('00000000-0000-4000-8000-00000000b202', '00000000-0000-4000-8000-00000000a102')
$$, '42501', null, '(a) B cannot bind its Piece to A''s asset_id');

-- (b) place A's Piece into B's own draft block.
select throws_ok($$
  insert into public.capsule_block_pieces (block_id, piece_id, position)
  values ('00000000-0000-4000-8000-00000000b501', '00000000-0000-4000-8000-00000000a202', 1)
$$, '42501', null, '(b) B cannot place A''s Piece in B''s block');

-- (c) set B's draft revision cover to A's Piece.
select throws_ok($$
  update public.capsule_revisions
    set cover_piece_id = '00000000-0000-4000-8000-00000000a202'
    where id = '00000000-0000-4000-8000-00000000b401'
$$, '42501', null, '(c) B cannot set A''s Piece as revision cover');

-- (d) set B's world cover to A's Piece.
select throws_ok($$
  update public.world_settings
  set cover_piece_id = '00000000-0000-4000-8000-00000000a202'
  where user_id = 'bbbbbbbb-0000-4000-8000-000000000002'
$$, '42501', null, '(d) B cannot set A''s Piece as world cover');

-- (e) set B's world opener to A's Capsule.
select lives_ok($$
  update public.world_settings set theme_key = 'journal'
  where user_id = 'bbbbbbbb-0000-4000-8000-000000000002'
$$, '(e-pre) B can update its own world_settings');
select throws_ok($$
  update public.world_settings
    set opening_capsule_id = '00000000-0000-4000-8000-00000000a301'
    where user_id = 'bbbbbbbb-0000-4000-8000-000000000002'
$$, '42501', null, '(e) B cannot open on A''s Capsule');

-- Escalation assertion: the rejected (a) means A's private asset is still not
-- publicly reachable, even though B is welcome to publish its own world later.
select is(
  public.composed_asset_is_public('00000000-0000-4000-8000-00000000a102'),
  false,
  'escalation blocked: A''s private asset stays non-public after B''s rejected bind');

-- ===========================================================================
-- Section 2 — A cannot self-publish or set publication columns/pointers (§5.1)
-- ===========================================================================

select pg_temp.become_user('aaaaaaaa-0000-4000-8000-000000000001');

select throws_ok($$
  update public.profiles set is_published = false
    where id = 'aaaaaaaa-0000-4000-8000-000000000001'
$$, '42501', null, 'A cannot write profiles.is_published (off allowlist)');

select throws_ok($$
  update public.profiles set published_at = now()
    where id = 'aaaaaaaa-0000-4000-8000-000000000001'
$$, '42501', null, 'A cannot write profiles.published_at (off allowlist)');

-- Insert a revision directly as published → blocked by WITH CHECK(state='draft').
select throws_ok($$
  insert into public.capsule_revisions (capsule_id, revision_number, state, title)
  values ('00000000-0000-4000-8000-00000000a302', 1, 'published', 'sneaky')
$$, '42501', null, 'A cannot insert a published revision directly');

-- Direct revision inserts are no longer granted; the RPC is the only production write boundary.
select throws_ok($$
  insert into public.capsule_revisions (capsule_id, revision_number, state, title, published_at)
  values ('00000000-0000-4000-8000-00000000a302', 2, 'draft', 'stamped', now())
$$, '42501', null, 'A cannot insert a stamped draft directly');

select throws_ok($$
  update public.capsules
    set current_published_revision_id = '00000000-0000-4000-8000-00000000a402'
    where id = '00000000-0000-4000-8000-00000000a301'
$$, '42501', null, 'A cannot set current_published_revision_id (off allowlist)');

select throws_ok($$
  update public.capsules
    set current_draft_revision_id = '00000000-0000-4000-8000-00000000a402'
    where id = '00000000-0000-4000-8000-00000000a301'
$$, '42501', null, 'A cannot set current_draft_revision_id (off allowlist)');

-- Published revision children have no direct client mutation grant.
select throws_ok($$
  update public.capsule_revisions set title = 'hacked'
    where id = '00000000-0000-4000-8000-00000000a401'
$$, '42501', null, 'A cannot UPDATE a published revision directly');
select is(
  (select title from public.capsule_revisions where id = '00000000-0000-4000-8000-00000000a401'),
  'A Published',
  'published revision title is unchanged (immutable to client)');

-- state / published_at are off the client allowlist even on a DRAFT row, so a
-- direct self-transition or timestamp stamp via UPDATE is rejected.
select throws_ok($$
  update public.capsule_revisions set state = 'published'
    where id = '00000000-0000-4000-8000-00000000a402'
$$, '42501', null, 'A cannot UPDATE a draft to state=published (off allowlist)');

select throws_ok($$
  update public.capsule_revisions set published_at = now()
    where id = '00000000-0000-4000-8000-00000000a402'
$$, '42501', null, 'A cannot UPDATE published_at on a draft (off allowlist)');

-- Direct revision deletion is also removed from the authenticated grant.
select throws_ok($$
  delete from public.capsule_revisions where id = '00000000-0000-4000-8000-00000000a401'
$$, '42501', null, 'A cannot DELETE a published revision directly');
select is(
  (select count(*)::int from public.capsule_revisions where id = '00000000-0000-4000-8000-00000000a401'),
  1, 'published revision survives the client DELETE attempt (immutable)');

-- ===========================================================================
-- Section 3 — Composite pointer FK forbids cross-Capsule references (§4.6)
-- ===========================================================================

select pg_temp.become_postgres();
-- Force immediate checking so the deferred FK violation surfaces on the
-- statement (throws_ok cannot catch a violation deferred to commit).
set constraints all immediate;

select throws_ok($$
  update public.capsules
    set current_published_revision_id = '00000000-0000-4000-8000-00000000a401'
    where id = '00000000-0000-4000-8000-00000000b301'
$$, '23503', null, 'composite FK rejects pointing capsule B at capsule A''s revision');

-- ===========================================================================
-- Section 4 — set_current_draft_revision validates owner + draft target (§4.6)
-- ===========================================================================

select pg_temp.become_user('bbbbbbbb-0000-4000-8000-000000000002');
select throws_ok($$
  select public.set_current_draft_revision(
    '00000000-0000-4000-8000-00000000a301', '00000000-0000-4000-8000-00000000a402')
$$, '42501', null, 'non-owner cannot move A''s draft pointer');

select pg_temp.become_user('aaaaaaaa-0000-4000-8000-000000000001');
select throws_ok($$
  select public.set_current_draft_revision(
    '00000000-0000-4000-8000-00000000a301', '00000000-0000-4000-8000-00000000a401')
$$, '23514', null, 'draft pointer rejects a published (non-draft) target');

select lives_ok($$
  select public.set_current_draft_revision(
    '00000000-0000-4000-8000-00000000a301', '00000000-0000-4000-8000-00000000a402')
$$, 'owner can point draft slot at a real draft of the same Capsule');

-- ===========================================================================
-- Section 5 — media_cleanup_jobs has no client access (§5.2)
-- ===========================================================================

select pg_temp.become_user('aaaaaaaa-0000-4000-8000-000000000001');
select throws_ok($$
  select 1 from public.media_cleanup_jobs
$$, '42501', null, 'authenticated cannot read media_cleanup_jobs');
select throws_ok($$
  insert into public.media_cleanup_jobs (storage_path) values ('aaaaaaaa-0000-4000-8000-000000000001/x.jpg')
$$, '42501', null, 'authenticated cannot inject a cleanup job');

select pg_temp.become_anon();
select throws_ok($$
  select 1 from public.media_cleanup_jobs
$$, '42501', null, 'anon cannot read media_cleanup_jobs');

-- ===========================================================================
-- Section 6 — NOT NULL enforced by explicit NULL; defaults fill on omission
-- ===========================================================================

select pg_temp.become_postgres();

select throws_ok($$
  insert into public.capsules (id, user_id, slug, status)
  values (gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-000000000001', 'nn-status', null)
$$, '23502', null, 'capsules.status = NULL fails');
select throws_ok($$
  insert into public.capsule_revisions (capsule_id, revision_number, state, title)
  values (null, 1, 'draft', 't')
$$, '23502', null, 'capsule_revisions.capsule_id = NULL fails');
select throws_ok($$
  insert into public.capsule_revisions (capsule_id, revision_number, state, title)
  values ('00000000-0000-4000-8000-00000000a302', null, 'draft', 't')
$$, '23502', null, 'capsule_revisions.revision_number = NULL fails');
select throws_ok($$
  insert into public.capsule_revisions (capsule_id, revision_number, state, title)
  values ('00000000-0000-4000-8000-00000000a302', 5, null, 't')
$$, '23502', null, 'capsule_revisions.state = NULL fails');
select throws_ok($$
  insert into public.capsule_revisions (capsule_id, revision_number, state, title)
  values ('00000000-0000-4000-8000-00000000a302', 6, 'draft', null)
$$, '23502', null, 'capsule_revisions.title = NULL fails');

-- Omission of defaulted columns SUCCEEDS and yields the default.
insert into public.capsules (id, user_id, slug)
  values ('00000000-0000-4000-8000-0000000000f1', 'aaaaaaaa-0000-4000-8000-000000000001', 'default-status');
select is(
  (select status::text from public.capsules where id = '00000000-0000-4000-8000-0000000000f1'),
  'active', 'omitting capsules.status yields default active');
insert into public.capsule_revisions (id, capsule_id, revision_number, title)
  values ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-0000000000f1', 1, 'defaulted');
select is(
  (select state from public.capsule_revisions where id = '00000000-0000-4000-8000-0000000000f2'),
  'draft', 'omitting capsule_revisions.state yields default draft');

-- ===========================================================================
-- Section 7 — Read isolation + published readability (anon + B)
-- ===========================================================================

select pg_temp.become_anon();
select is((select count(*)::int from public.capsules where id = '00000000-0000-4000-8000-00000000a301'), 1, 'anon reads A''s public Capsule');
select is((select count(*)::int from public.capsules where id = '00000000-0000-4000-8000-00000000b301'), 0, 'anon cannot read B''s unpublished Capsule');
select is((select count(*)::int from public.capsule_revisions where id = '00000000-0000-4000-8000-00000000a401'), 1, 'anon reads A''s published revision');
select is((select count(*)::int from public.capsule_revisions where id = '00000000-0000-4000-8000-00000000a402'), 0, 'anon cannot read A''s draft revision');
select is((select count(*)::int from public.capsule_blocks where id = '00000000-0000-4000-8000-00000000a501'), 1, 'anon reads a published block');
select is((select count(*)::int from public.capsule_blocks where id = '00000000-0000-4000-8000-00000000a502'), 0, 'anon cannot read a draft block');
select is((select count(*)::int from public.capsule_block_pieces where block_id = '00000000-0000-4000-8000-00000000a501'), 1, 'anon reads a published placement');
select is((select count(*)::int from public.capsule_block_pieces where block_id = '00000000-0000-4000-8000-00000000a502'), 0, 'anon cannot read a draft placement');
select is((select count(*)::int from public.pieces where id = '00000000-0000-4000-8000-00000000a201'), 1, 'anon reads a publicly placed Piece');
select is((select count(*)::int from public.pieces where id = '00000000-0000-4000-8000-00000000a202'), 0, 'anon cannot read a draft-only Piece');
select is((select count(*)::int from public.image_pieces where piece_id = '00000000-0000-4000-8000-00000000a201'), 1, 'anon reads the published image_piece');
select is((select count(*)::int from public.image_pieces where piece_id = '00000000-0000-4000-8000-00000000a202'), 0, 'anon cannot read the private image_piece');
select is((select count(*)::int from public.world_settings where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 1, 'anon reads A''s world (published profile)');
select is((select count(*)::int from public.profile_capsules where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 1, 'anon reads A''s visible profile Capsule');

select pg_temp.become_user('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from public.capsule_revisions where id = '00000000-0000-4000-8000-00000000a402'), 0, 'B cannot read A''s draft revision');
select is((select count(*)::int from public.pieces where id = '00000000-0000-4000-8000-00000000a202'), 0, 'B cannot read A''s private Piece');

-- ===========================================================================
-- Section 8 — composed_asset_is_public / piece_publicly_placed correctness
-- ===========================================================================

select pg_temp.become_postgres();
select is(public.composed_asset_is_public('00000000-0000-4000-8000-00000000a101'), true,  'asset in published placement is public');
select is(public.composed_asset_is_public('00000000-0000-4000-8000-00000000a102'), false, 'asset only in a draft is not public');
select is(public.composed_asset_is_public('00000000-0000-4000-8000-00000000b101'), false, 'B''s asset (unpublished) is not public');
select is(public.piece_publicly_placed('00000000-0000-4000-8000-00000000a201'), true,  'Piece in published placement is public');
select is(public.piece_publicly_placed('00000000-0000-4000-8000-00000000a202'), false, 'Piece only in a draft is not public');

-- ===========================================================================
-- Section 9 — NO ACTION still rejects a STANDALONE delete of a bound/placed row
-- (while the full owner cascade in Section 13 succeeds — that is the P1 point).
-- ===========================================================================

select pg_temp.become_user('aaaaaaaa-0000-4000-8000-000000000001');
select throws_ok($$
  delete from public.visual_assets where id = '00000000-0000-4000-8000-00000000a101'
$$, '23503', null, 'cannot delete an asset still bound to an image_piece (no action)');
-- pieceA_pub is placed in the published block → standalone delete rejected too.
select throws_ok($$
  delete from public.pieces where id = '00000000-0000-4000-8000-00000000a201'
$$, '23503', null, 'cannot delete a Piece still placed in a block (no action)');

-- ===========================================================================
-- Section 10 — Admin (app_admins) reads otherwise-private composition
-- ===========================================================================

select pg_temp.become_user('cccccccc-0000-4000-8000-000000000003');
select is((select count(*)::int from public.capsule_revisions where id = '00000000-0000-4000-8000-00000000a402'), 1, 'admin reads A''s draft revision');
select is((select count(*)::int from public.capsule_blocks where id = '00000000-0000-4000-8000-00000000a502'), 1, 'admin reads A''s draft block');
select is((select count(*)::int from public.pieces where id = '00000000-0000-4000-8000-00000000a202'), 1, 'admin reads A''s private Piece');

-- ===========================================================================
-- Section 11 — Archived (non-current) revisions are not public (helper state)
-- ===========================================================================

select pg_temp.become_postgres();
insert into public.capsules (id, user_id, slug)
  values ('00000000-0000-4000-8000-00000000a303', 'aaaaaaaa-0000-4000-8000-000000000001', 'a-capsule-e');
insert into public.capsule_revisions (id, capsule_id, revision_number, state, title, published_at) values
  ('00000000-0000-4000-8000-00000000a411', '00000000-0000-4000-8000-00000000a303', 1, 'archived', 'E Old', now() - interval '1 day'),
  ('00000000-0000-4000-8000-00000000a412', '00000000-0000-4000-8000-00000000a303', 2, 'published', 'E New', now());
update public.capsules set current_published_revision_id = '00000000-0000-4000-8000-00000000a412'
  where id = '00000000-0000-4000-8000-00000000a303';
insert into public.pieces (id, user_id) values
  ('00000000-0000-4000-8000-00000000a211', 'aaaaaaaa-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-00000000a212', 'aaaaaaaa-0000-4000-8000-000000000001');
insert into public.capsule_blocks (id, revision_id, block_type, position) values
  ('00000000-0000-4000-8000-00000000a511', '00000000-0000-4000-8000-00000000a411', 'hero', 0),
  ('00000000-0000-4000-8000-00000000a512', '00000000-0000-4000-8000-00000000a412', 'hero', 0);
insert into public.capsule_block_pieces (block_id, piece_id, position) values
  ('00000000-0000-4000-8000-00000000a511', '00000000-0000-4000-8000-00000000a211', 0),  -- archived rev
  ('00000000-0000-4000-8000-00000000a512', '00000000-0000-4000-8000-00000000a212', 0);  -- current published

select is(public.published_revision_is_public('00000000-0000-4000-8000-00000000a412'), true,  'current published revision is public');
select is(public.published_revision_is_public('00000000-0000-4000-8000-00000000a411'), false, 'archived (non-current) revision is not public');
select is(public.piece_publicly_placed('00000000-0000-4000-8000-00000000a212'), true,  'Piece in current published revision is public');
select is(public.piece_publicly_placed('00000000-0000-4000-8000-00000000a211'), false, 'Piece only in an archived revision is not public');

-- ===========================================================================
-- Section 12 — Unpublished profile blocks the ENTIRE nested public chain, even
-- when the Capsule itself carries a current published revision.
-- ===========================================================================

select pg_temp.become_postgres();
insert into public.capsule_revisions (id, capsule_id, revision_number, state, title, published_at)
  values ('00000000-0000-4000-8000-00000000b411', '00000000-0000-4000-8000-00000000b301', 2, 'published', 'B Pub', now());
update public.capsules set current_published_revision_id = '00000000-0000-4000-8000-00000000b411'
  where id = '00000000-0000-4000-8000-00000000b301';
insert into public.capsule_blocks (id, revision_id, block_type, position)
  values ('00000000-0000-4000-8000-00000000b511', '00000000-0000-4000-8000-00000000b411', 'hero', 0);
insert into public.capsule_block_pieces (block_id, piece_id, position)
  values ('00000000-0000-4000-8000-00000000b511', '00000000-0000-4000-8000-00000000b201', 0);
insert into public.profile_capsules (user_id, capsule_id, position, is_visible)
  values ('bbbbbbbb-0000-4000-8000-000000000002', '00000000-0000-4000-8000-00000000b301', 0, true);

select pg_temp.become_anon();
select is((select count(*)::int from public.capsules where id = '00000000-0000-4000-8000-00000000b301'), 0, 'unpublished owner hides the Capsule (despite a published revision)');
select is((select count(*)::int from public.capsule_revisions where id = '00000000-0000-4000-8000-00000000b411'), 0, 'unpublished owner hides the published revision');
select is((select count(*)::int from public.capsule_blocks where id = '00000000-0000-4000-8000-00000000b511'), 0, 'unpublished owner hides the block');
select is((select count(*)::int from public.capsule_block_pieces where block_id = '00000000-0000-4000-8000-00000000b511'), 0, 'unpublished owner hides the placement');
select is((select count(*)::int from public.pieces where id = '00000000-0000-4000-8000-00000000b201'), 0, 'unpublished owner hides the Piece');
select is((select count(*)::int from public.profile_capsules where user_id = 'bbbbbbbb-0000-4000-8000-000000000002'), 0, 'unpublished owner hides profile_capsules');
select is(public.composed_asset_is_public('00000000-0000-4000-8000-00000000b101'), false, 'unpublished owner: asset stays non-public even when placed in a published revision');

-- ===========================================================================
-- Section 13 — Full owner cascade deletion succeeds; outbox row survives (§4.11,
-- Finding P1). User D owns a Piece that is BOTH bound (image_pieces) AND placed
-- (capsule_block_pieces) — the cross-branch NO ACTION case that RESTRICT broke.
-- ===========================================================================

select pg_temp.become_postgres();
insert into auth.users (instance_id, id, aud, role, email)
  values ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'p2-d@test.local');
insert into public.visual_assets (id, user_id, storage_path)
  values ('00000000-0000-4000-8000-00000000d101', 'dddddddd-0000-4000-8000-000000000004', 'dddddddd-0000-4000-8000-000000000004/d.jpg');
insert into public.pieces (id, user_id) values ('00000000-0000-4000-8000-00000000d201', 'dddddddd-0000-4000-8000-000000000004');
insert into public.image_pieces (piece_id, asset_id) values ('00000000-0000-4000-8000-00000000d201', '00000000-0000-4000-8000-00000000d101');
insert into public.capsules (id, user_id, slug) values ('00000000-0000-4000-8000-00000000d301', 'dddddddd-0000-4000-8000-000000000004', 'd-capsule');
insert into public.capsule_revisions (id, capsule_id, revision_number, state, title) values ('00000000-0000-4000-8000-00000000d401', '00000000-0000-4000-8000-00000000d301', 1, 'draft', 'D Draft');
insert into public.capsule_blocks (id, revision_id, block_type, position) values ('00000000-0000-4000-8000-00000000d501', '00000000-0000-4000-8000-00000000d401', 'hero', 0);
insert into public.capsule_block_pieces (block_id, piece_id, position) values ('00000000-0000-4000-8000-00000000d501', '00000000-0000-4000-8000-00000000d201', 0);

-- The cross-branch NO ACTION FKs (image_pieces.asset_id, capsule_block_pieces
-- .piece_id) are DEFERRABLE INITIALLY DEFERRED. Section 3 put the transaction in
-- IMMEDIATE mode, so switch back to DEFERRED for the account cascade: plain /
-- immediate NO ACTION fires on the visual_assets (and pieces) branch before the
-- sibling cascade clears the referencing row and aborts the delete — that is the
-- regression the round-4 NO-ACTION-only fix did NOT resolve.
set constraints all deferred;
select lives_ok($$
  delete from auth.users where id = 'dddddddd-0000-4000-8000-000000000004'
$$, 'full owner cascade deletion succeeds (deferred NO ACTION lets sibling cascades run)');

-- Force the deferred checks to run NOW: they must find no dangling references,
-- proving the cascade left the graph consistent rather than merely postponing a
-- violation past this rolled-back transaction.
select lives_ok($$
  set constraints all immediate
$$, 'deferred NO ACTION checks pass at check time (cascade fully consistent)');

-- The non-cascading outbox row for D's deleted image_piece survives the purge
-- (piece_id is always captured by the enqueue trigger, regardless of branch
-- ordering; storage_path may be null in the cascade case — folder-purge covers
-- account deletion, §4.11).
select is(
  (select count(*)::int from public.media_cleanup_jobs
     where piece_id = '00000000-0000-4000-8000-00000000d201'),
  1, 'enqueue trigger left a surviving cleanup job for the deleted Piece');

select * from finish();
rollback;

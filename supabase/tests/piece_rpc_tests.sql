-- Piece command contracts.
-- Run with: supabase test db  (after `supabase db reset` applies 0006–0013).
--
-- Self-contained: own transaction + rollback, own fixtures, own pgTAP plan.
-- Proves the two Studio write RPCs added in 0013:
--   * create_image_piece: atomic pieces+image_pieces from an OWNED asset;
--     idempotent per asset; rejects a non-owned asset; anon cannot execute.
--   * create_draft_capsule: atomic capsule + revision 1 draft + draft pointer;
--     enforces slug/title CHECKs and the unique(user_id, slug); anon rejected.
--
-- Fixture UUIDs:
--   user A  aaaaaaaa-0000-4000-8000-000000000001
--   user B  bbbbbbbb-0000-4000-8000-000000000002
--   assetA1 ...a101   assetA2 ...a102   assetB1 ...b101

begin;

create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to anon, authenticated;
grant execute on all functions in schema extensions to anon, authenticated;

-- Impersonation helpers (temp schema; gone on rollback).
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

-- Fixtures (as postgres; the auth trigger creates the profiles).
insert into auth.users (instance_id, id, aud, role, email)
values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'p3-a@test.local'),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'p3-b@test.local');

insert into public.visual_assets (id, user_id, storage_path) values
  ('00000000-0000-4000-8000-00000000a101', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001/a1.jpg'),
  ('00000000-0000-4000-8000-00000000a102', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001/a2.jpg'),
  ('00000000-0000-4000-8000-00000000b101', 'bbbbbbbb-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002/b1.jpg');

select * from no_plan();

-- ===========================================================================
-- create_image_piece
-- ===========================================================================

select pg_temp.become_user('aaaaaaaa-0000-4000-8000-000000000001');

-- Happy path: returns a piece id, and exactly one image piece wraps the asset.
select isnt(
  public.create_image_piece('00000000-0000-4000-8000-00000000a101', 'a shoreline'),
  null, 'create_image_piece returns a piece id');

select pg_temp.become_postgres();
select is(
  (select count(*)::int
     from public.pieces p
     join public.image_pieces ip on ip.piece_id = p.id
    where ip.asset_id = '00000000-0000-4000-8000-00000000a101'
      and p.user_id = 'aaaaaaaa-0000-4000-8000-000000000001'
      and p.kind = 'image' and p.status = 'active'),
  1, 'one active image Piece owned by A now wraps assetA1');
select is(
  (select default_alt_text from public.image_pieces
     where asset_id = '00000000-0000-4000-8000-00000000a101'),
  'a shoreline', 'default_alt_text is stored on the image_piece');

-- Idempotency: a second call returns the SAME piece and adds no duplicate.
select pg_temp.become_user('aaaaaaaa-0000-4000-8000-000000000001');
select is(
  public.create_image_piece('00000000-0000-4000-8000-00000000a101'),
  (select ip.piece_id from public.image_pieces ip
     where ip.asset_id = '00000000-0000-4000-8000-00000000a101'),
  'create_image_piece is idempotent (returns the existing piece for the asset)');
select pg_temp.become_postgres();
select is(
  (select count(*)::int from public.image_pieces
     where asset_id = '00000000-0000-4000-8000-00000000a101'),
  1, 'idempotent second call created no duplicate image_piece');

-- Cross-owner rejection: B cannot wrap A's asset (owns_asset gate → 42501).
select pg_temp.become_user('bbbbbbbb-0000-4000-8000-000000000002');
select throws_ok($$
  select public.create_image_piece('00000000-0000-4000-8000-00000000a101')
$$, '42501', null, 'create_image_piece rejects wrapping another user''s asset');
select pg_temp.become_postgres();
select is(
  (select count(*)::int from public.pieces
     where user_id = 'bbbbbbbb-0000-4000-8000-000000000002'),
  0, 'rejected cross-owner call left no orphan Piece for B');

-- Anon has no EXECUTE grant.
select pg_temp.become_anon();
select throws_ok($$
  select public.create_image_piece('00000000-0000-4000-8000-00000000a101')
$$, '42501', null, 'anon cannot execute create_image_piece');

-- ===========================================================================
-- create_draft_capsule
-- ===========================================================================

select pg_temp.become_user('aaaaaaaa-0000-4000-8000-000000000001');
select isnt(
  public.create_draft_capsule('my-first-draft', 'My First Draft'),
  null, 'create_draft_capsule returns a capsule id');

select pg_temp.become_postgres();
select is(
  (select count(*)::int
     from public.capsules c
     join public.capsule_revisions r on r.id = c.current_draft_revision_id
    where c.user_id = 'aaaaaaaa-0000-4000-8000-000000000001'
      and c.slug = 'my-first-draft' and c.status = 'active'
      and r.capsule_id = c.id
      and r.revision_number = 1 and r.state = 'draft' and r.title = 'My First Draft'),
  1, 'draft capsule + revision 1 created with the draft pointer set');

-- CHECK enforcement: bad slug, over-long title.
select pg_temp.become_user('aaaaaaaa-0000-4000-8000-000000000001');
select throws_ok($$
  select public.create_draft_capsule('Bad Slug!', 'x')
$$, '23514', null, 'invalid slug rejected by the slug CHECK');
select throws_ok($$
  select public.create_draft_capsule('long-title', repeat('x', 121))
$$, '23514', null, 'title over 120 chars rejected by the title CHECK');

-- unique(user_id, slug): a duplicate slug for the same owner is rejected.
select lives_ok($$
  select public.create_draft_capsule('dup-slug', 'One')
$$, 'first draft with a slug succeeds');
select throws_ok($$
  select public.create_draft_capsule('dup-slug', 'Two')
$$, '23505', null, 'duplicate (user_id, slug) rejected');
select pg_temp.become_postgres();
select is(
  (select count(*)::int from public.capsules
     where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' and slug = 'dup-slug'),
  1, 'rejected duplicate left exactly one capsule with that slug');

-- Anon cannot execute.
select pg_temp.become_anon();
select throws_ok($$
  select public.create_draft_capsule('anon-draft', 'x')
$$, '42501', null, 'anon cannot execute create_draft_capsule');

select * from finish();
rollback;

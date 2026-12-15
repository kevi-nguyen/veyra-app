-- Deterministic Worlds discovery, quiet appreciation, and recognition.
begin;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;

create function pg_temp.user_as(uid uuid) returns void language plpgsql as $fn$ begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $fn$;
create function pg_temp.anon_as() returns void language plpgsql as $fn$ begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $fn$;
create function pg_temp.root_as() returns void language plpgsql as $fn$ begin
  perform set_config('role', 'none', true); perform set_config('request.jwt.claims', '', true);
end $fn$;

-- Keep global discovery assertions deterministic when this suite runs against
-- a populated development database. Every change remains inside this test's
-- transaction and is rolled back below.
update public.profiles set is_published = false;
delete from public.editorial_features;

insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-6000-4000-8000-000000000001', 'authenticated', 'authenticated', 'p6-a@test.local'),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-6000-4000-8000-000000000002', 'authenticated', 'authenticated', 'p6-b@test.local'),
  ('00000000-0000-0000-0000-000000000000', 'cccccccc-6000-4000-8000-000000000003', 'authenticated', 'authenticated', 'p6-c@test.local'),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-6000-4000-8000-000000000004', 'authenticated', 'authenticated', 'p6-d@test.local');
update public.profiles set
  username = case id
    when 'aaaaaaaa-6000-4000-8000-000000000001' then 'p6a6000'
    when 'bbbbbbbb-6000-4000-8000-000000000002' then 'p6b6000'
    when 'cccccccc-6000-4000-8000-000000000003' then 'p6c6000'
    else 'p6private6000' end,
  world_title = case id
    when 'aaaaaaaa-6000-4000-8000-000000000001' then 'World Alpha'
    when 'cccccccc-6000-4000-8000-000000000003' then 'World Charlie'
    else 'Private World' end
where id in (
  'aaaaaaaa-6000-4000-8000-000000000001',
  'bbbbbbbb-6000-4000-8000-000000000002',
  'cccccccc-6000-4000-8000-000000000003',
  'dddddddd-6000-4000-8000-000000000004'
);
insert into public.visual_assets (id, user_id, storage_path, origin_type) values
  ('00000000-0000-4000-8000-000000006101', 'aaaaaaaa-6000-4000-8000-000000000001', 'aaaaaaaa-6000-4000-8000-000000000001/a.jpg', 'original'),
  ('00000000-0000-4000-8000-000000006102', 'aaaaaaaa-6000-4000-8000-000000000001', 'aaaaaaaa-6000-4000-8000-000000000001/a2.jpg', 'original'),
  ('00000000-0000-4000-8000-000000006103', 'aaaaaaaa-6000-4000-8000-000000000001', 'aaaaaaaa-6000-4000-8000-000000000001/a3.jpg', 'original'),
  ('00000000-0000-4000-8000-000000006104', 'aaaaaaaa-6000-4000-8000-000000000001', 'aaaaaaaa-6000-4000-8000-000000000001/a4.jpg', 'original'),
  ('00000000-0000-4000-8000-000000006301', 'cccccccc-6000-4000-8000-000000000003', 'cccccccc-6000-4000-8000-000000000003/c.jpg', 'original'),
  ('00000000-0000-4000-8000-000000006302', 'cccccccc-6000-4000-8000-000000000003', 'cccccccc-6000-4000-8000-000000000003/c2.jpg', 'original'),
  ('00000000-0000-4000-8000-000000006303', 'cccccccc-6000-4000-8000-000000000003', 'cccccccc-6000-4000-8000-000000000003/c3.jpg', 'original'),
  ('00000000-0000-4000-8000-000000006304', 'cccccccc-6000-4000-8000-000000000003', 'cccccccc-6000-4000-8000-000000000003/c4.jpg', 'original');

create function pg_temp.composition_blocks(hero uuid, b uuid, c uuid, d uuid, hero_variant text)
returns jsonb language sql immutable as $fn$
  select jsonb_build_array(
    jsonb_build_object('type','hero','variant',hero_variant,'config','{}'::jsonb,
      'placements',jsonb_build_array(jsonb_build_object('pieceId',hero,'focalX',0.5,'focalY',0.5,'cropMode','cover','altText','Opening image'))),
    jsonb_build_object('type','sequence','variant','triptych','config','{}'::jsonb,
      'placements',jsonb_build_array(
        jsonb_build_object('pieceId',b,'focalX',0.5,'focalY',0.5,'cropMode','cover','altText','Second image'),
        jsonb_build_object('pieceId',c,'focalX',0.5,'focalY',0.5,'cropMode','cover','altText','Third image'),
        jsonb_build_object('pieceId',d,'focalX',0.5,'focalY',0.5,'cropMode','cover','altText','Fourth image'))));
$fn$;

select pg_temp.user_as('aaaaaaaa-6000-4000-8000-000000000001');
select public.create_image_piece('00000000-0000-4000-8000-000000006101', 'Alpha image') as piece_a \gset
select public.create_image_piece('00000000-0000-4000-8000-000000006102', 'Alpha two') as piece_a2 \gset
select public.create_image_piece('00000000-0000-4000-8000-000000006103', 'Alpha three') as piece_a3 \gset
select public.create_image_piece('00000000-0000-4000-8000-000000006104', 'Alpha four') as piece_a4 \gset
select public.create_draft_capsule('alpha-opening', 'Alpha opening') as capsule_a \gset
select public.save_capsule_draft(:'capsule_a', 'Alpha opening', null, 'monograph', :'piece_a',
  pg_temp.composition_blocks(:'piece_a', :'piece_a2', :'piece_a3', :'piece_a4', 'quiet'));
select public.publish_capsule(:'capsule_a');

select pg_temp.user_as('cccccccc-6000-4000-8000-000000000003');
select public.create_image_piece('00000000-0000-4000-8000-000000006301', 'Charlie image') as piece_c \gset
select public.create_image_piece('00000000-0000-4000-8000-000000006302', 'Charlie two') as piece_c2 \gset
select public.create_image_piece('00000000-0000-4000-8000-000000006303', 'Charlie three') as piece_c3 \gset
select public.create_image_piece('00000000-0000-4000-8000-000000006304', 'Charlie four') as piece_c4 \gset
select public.create_draft_capsule('charlie-opening', 'Charlie opening') as capsule_c \gset
select public.save_capsule_draft(:'capsule_c', 'Charlie opening', null, 'journal', :'piece_c',
  pg_temp.composition_blocks(:'piece_c', :'piece_c2', :'piece_c3', :'piece_c4', 'inset'));
select public.publish_capsule(:'capsule_c');

select pg_temp.root_as();
update public.capsule_revisions set published_at = '2026-07-12 12:00:00+00'
where id in (
  select current_published_revision_id from public.capsules where id in (:'capsule_a', :'capsule_c')
);
insert into public.editorial_features (target_type, target_id, position, label)
values ('profile', 'aaaaaaaa-6000-4000-8000-000000000001', 2, 'Editor selection');

select * from no_plan();

select pg_temp.anon_as();
select is(
  (select string_agg(username, ',' order by rank_position, published_at desc, world_id)
     from public.discover_worlds('new', 12)),
  'p6a6000,p6c6000',
  'new Worlds use publication recency and stable UUID tie-breaking');
select is((select username from public.discover_worlds('new', 1)), 'p6a6000',
  'first deterministic page starts at the stable lower World UUID');
select is((select username from public.discover_worlds(
  'new', 1, 0, '2026-07-12 12:00:00+00', 'aaaaaaaa-6000-4000-8000-000000000001')),
  'p6c6000', 'cursor pagination continues after an equal-time stable UUID tie');
select is((select count(*)::int from public.discover_worlds('following', 12)), 0,
  'anonymous cold start has an empty following strand');
select is((select count(*)::int from public.discover_worlds('featured', 12)), 1, 'only active editorial targets enter Featured');
select is((select username from public.discover_worlds('featured', 12)), 'p6a6000', 'Featured resolves a public World');
select is((select count(*)::int from public.search_public_worlds('private', 20)), 0, 'unpublished profiles never enter search');
select is((select username from public.search_public_worlds('Alpha', 20)), 'p6a6000', 'search resolves public World title');
select is((select result_type from public.search_public_catalog('World Alpha', 20)), 'world',
  'catalog search groups matching public Worlds');
select is((select capsule_title from public.search_public_catalog('Charlie opening', 20)), 'Charlie opening',
  'catalog search resolves matching published Capsule titles');
select ok(not has_table_privilege('anon', 'public.capsule_appreciations', 'SELECT'), 'anonymous clients cannot enumerate appreciation');

select pg_temp.user_as('bbbbbbbb-6000-4000-8000-000000000002');
select lives_ok($$insert into public.follows (follower_id, following_id)
  values ('bbbbbbbb-6000-4000-8000-000000000002', 'aaaaaaaa-6000-4000-8000-000000000001')$$,
  'viewer can follow a public World');
select is((select username from public.discover_worlds('following', 12)), 'p6a6000', 'following strand contains only followed public Worlds');
select lives_ok(format($sql$insert into public.capsule_appreciations (user_id, capsule_id)
  values ('bbbbbbbb-6000-4000-8000-000000000002', %L)$sql$, :'capsule_a'), 'viewer quietly appreciates a public Capsule');
select throws_ok(format($sql$insert into public.capsule_appreciations (user_id, capsule_id)
  values ('dddddddd-6000-4000-8000-000000000004', %L)$sql$, :'capsule_c'), '42501', null,
  'appreciation actor spoofing is rejected');

select pg_temp.user_as('aaaaaaaa-6000-4000-8000-000000000001');
select lives_ok(format($sql$select public.reorder_profile_capsules(array[%L]::uuid[])$sql$, :'capsule_a'),
  'owner can atomically persist the complete visible Capsule order');
select throws_ok(format($sql$select public.reorder_profile_capsules(array[%L]::uuid[])$sql$, :'capsule_c'),
  '22023', null, 'owner cannot place another World Capsule in their order');
select is((select count(*)::int from public.capsule_appreciations where capsule_id=:'capsule_a'), 1,
  'Capsule owner can read private recognition');
select is((select count(*)::int from public.world_recognition(20)), 2,
  'creator receives one follow and one appreciation event');
select throws_ok(format($sql$insert into public.capsule_appreciations (user_id, capsule_id)
  values ('aaaaaaaa-6000-4000-8000-000000000001', %L)$sql$, :'capsule_a'), '42501', null,
  'creator cannot appreciate their own Capsule');

select pg_temp.user_as('cccccccc-6000-4000-8000-000000000003');
insert into public.blocks (blocker_id, blocked_id)
values ('cccccccc-6000-4000-8000-000000000003', 'bbbbbbbb-6000-4000-8000-000000000002');
select pg_temp.user_as('bbbbbbbb-6000-4000-8000-000000000002');
select is((select count(*)::int from public.discover_worlds('new', 12) where username='p6c6000'), 0,
  'blocked relationships are excluded from discovery in either direction');
select is((select count(*)::int from public.search_public_worlds('p6c6000', 20)), 0,
  'blocked relationships are excluded from search');
select is((select count(*)::int from public.search_public_catalog('Charlie opening', 20)), 0,
  'blocked relationships are excluded from grouped catalog search');
select throws_ok($$insert into public.follows (follower_id, following_id)
  values ('bbbbbbbb-6000-4000-8000-000000000002', 'cccccccc-6000-4000-8000-000000000003')$$,
  '42501', null, 'blocked viewer cannot follow the World');
select throws_ok(format($sql$insert into public.capsule_appreciations (user_id, capsule_id)
  values ('bbbbbbbb-6000-4000-8000-000000000002', %L)$sql$, :'capsule_c'), '42501', null,
  'blocked viewer cannot appreciate the Capsule');

select pg_temp.root_as();
update public.capsules set status = 'removed' where id = :'capsule_a';
select pg_temp.anon_as();
select is((select count(*)::int from public.discover_worlds('new', 12) where username='p6a6000'), 0,
  'removed Capsules immediately leave discovery');

select * from finish();
rollback;

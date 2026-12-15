-- Publication, stable live revision, anonymous reads, and revocation.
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

insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-5000-4000-8000-000000000001', 'authenticated', 'authenticated', 'p5-a@test.local'),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-5000-4000-8000-000000000002', 'authenticated', 'authenticated', 'p5-b@test.local');
update public.profiles set username = 'phase5a', avatar_path = 'aaaaaaaa-5000-4000-8000-000000000001/avatar.jpg'
where id = 'aaaaaaaa-5000-4000-8000-000000000001';
insert into public.visual_assets (id, user_id, storage_path, origin_type) values
  ('00000000-0000-4000-8000-000000005101', 'aaaaaaaa-5000-4000-8000-000000000001', 'aaaaaaaa-5000-4000-8000-000000000001/public.jpg', 'original'),
  ('00000000-0000-4000-8000-000000005102', 'aaaaaaaa-5000-4000-8000-000000000001', 'aaaaaaaa-5000-4000-8000-000000000001/private.jpg', 'original'),
  ('00000000-0000-4000-8000-000000005103', 'aaaaaaaa-5000-4000-8000-000000000001', 'aaaaaaaa-5000-4000-8000-000000000001/unsourced.jpg', 'curated'),
  ('00000000-0000-4000-8000-000000005104', 'aaaaaaaa-5000-4000-8000-000000000001', 'aaaaaaaa-5000-4000-8000-000000000001/public-2.jpg', 'original'),
  ('00000000-0000-4000-8000-000000005105', 'aaaaaaaa-5000-4000-8000-000000000001', 'aaaaaaaa-5000-4000-8000-000000000001/public-3.jpg', 'original'),
  ('00000000-0000-4000-8000-000000005106', 'aaaaaaaa-5000-4000-8000-000000000001', 'aaaaaaaa-5000-4000-8000-000000000001/public-4.jpg', 'original');
insert into storage.objects (id, bucket_id, name) values
  (gen_random_uuid(), 'media', 'aaaaaaaa-5000-4000-8000-000000000001/public.jpg'),
  (gen_random_uuid(), 'media', 'aaaaaaaa-5000-4000-8000-000000000001/private.jpg');

select * from no_plan();
select pg_temp.user_as('aaaaaaaa-5000-4000-8000-000000000001');
select public.create_image_piece('00000000-0000-4000-8000-000000005101', 'Public image') as piece_a \gset
select public.create_image_piece('00000000-0000-4000-8000-000000005102', 'Unused image') as piece_unused \gset
select public.create_image_piece('00000000-0000-4000-8000-000000005103', 'Unsourced image') as piece_unsourced \gset
select public.create_image_piece('00000000-0000-4000-8000-000000005104', 'Public image two') as piece_b \gset
select public.create_image_piece('00000000-0000-4000-8000-000000005105', 'Public image three') as piece_c \gset
select public.create_image_piece('00000000-0000-4000-8000-000000005106', 'Public image four') as piece_d \gset
create function pg_temp.composition_blocks(hero uuid, b uuid, c uuid, d uuid)
returns jsonb language sql immutable as $fn$
  select jsonb_build_array(
    jsonb_build_object('type','hero','variant','quiet','config','{}'::jsonb,
      'placements',jsonb_build_array(jsonb_build_object('pieceId',hero,'focalX',0.2,'focalY',0.8,'cropMode','cover','altText','Hero image'))),
    jsonb_build_object('type','sequence','variant','triptych','config','{}'::jsonb,
      'placements',jsonb_build_array(
        jsonb_build_object('pieceId',b,'focalX',0.5,'focalY',0.5,'cropMode','cover','altText','Second image'),
        jsonb_build_object('pieceId',c,'focalX',0.5,'focalY',0.5,'cropMode','cover','altText','Third image'),
        jsonb_build_object('pieceId',d,'focalX',0.5,'focalY',0.5,'cropMode','cover','altText','Fourth image'))));
$fn$;
select public.create_draft_capsule('phase-five-sparse', 'Sparse draft') as sparse_capsule \gset
select public.save_capsule_draft(
  :'sparse_capsule', 'Sparse draft', null, 'monograph', :'piece_a',
  jsonb_build_array(jsonb_build_object(
    'type','hero','variant','quiet','config','{}'::jsonb,
    'placements',jsonb_build_array(jsonb_build_object(
      'pieceId',:'piece_a','focalX',0.5,'focalY',0.5,'cropMode','cover','altText','Only image')))));
select throws_ok(format('select public.publish_capsule(%L)', :'sparse_capsule'), '23514', null,
  'one-image drafts cannot become public Capsules');
select public.create_draft_capsule('phase-five', 'First live version') as capsule_a \gset
select public.save_capsule_draft(
  :'capsule_a', 'First live version', 'A stable deck', 'monograph', :'piece_a',
  pg_temp.composition_blocks(:'piece_a', :'piece_b', :'piece_c', :'piece_d'));
select lives_ok(format('select public.publish_capsule(%L)', :'capsule_a'), 'owner publishes a valid draft');

select pg_temp.root_as();
select isnt(
  (select current_draft_revision_id from public.capsules where id = :'capsule_a'),
  (select current_published_revision_id from public.capsules where id = :'capsule_a'),
  'publication forks a distinct private draft');
select is((select is_published from public.profiles where id='aaaaaaaa-5000-4000-8000-000000000001'), true, 'World is published');

select pg_temp.anon_as();
select is((select count(*)::int from public.capsules where id=:'capsule_a'), 1, 'anonymous visitor reads public Capsule identity');
select is((select count(*)::int from public.capsule_revisions where capsule_id=:'capsule_a'), 1, 'anonymous visitor sees only the live revision');
select is((select count(*)::int from public.visual_assets where id='00000000-0000-4000-8000-000000005101'), 1, 'placed live asset is readable');
select is((select count(*)::int from public.visual_assets where id='00000000-0000-4000-8000-000000005102'), 0, 'unused asset stays private');
select is((select count(*)::int from storage.objects where name='aaaaaaaa-5000-4000-8000-000000000001/public.jpg'), 1, 'anonymous visitor may request a signed URL for live media');
select is((select count(*)::int from storage.objects where name='aaaaaaaa-5000-4000-8000-000000000001/private.jpg'), 0, 'anonymous visitor cannot sign unused media');

select pg_temp.user_as('aaaaaaaa-5000-4000-8000-000000000001');
select public.save_capsule_draft(
  :'capsule_a', 'Unpublished edit', null, 'poster', :'piece_a',
  pg_temp.composition_blocks(:'piece_a', :'piece_b', :'piece_c', :'piece_d'));
select pg_temp.anon_as();
select is((select title from public.capsule_revisions where capsule_id=:'capsule_a'), 'First live version', 'draft edits do not mutate the live revision');

select pg_temp.user_as('aaaaaaaa-5000-4000-8000-000000000001');
select lives_ok(format('select public.publish_capsule(%L)', :'capsule_a'), 'owner explicitly updates the live version');
select pg_temp.anon_as();
select is((select title from public.capsule_revisions where capsule_id=:'capsule_a'), 'Unpublished edit', 'anonymous visitor sees the exact newly published revision');
select is((select count(*)::int from public.capsule_revisions where capsule_id=:'capsule_a'), 1, 'archived history and the new draft remain private');

select pg_temp.user_as('aaaaaaaa-5000-4000-8000-000000000001');
select public.save_capsule_draft(
  :'capsule_a', 'Missing source', null, 'journal', :'piece_unsourced',
  pg_temp.composition_blocks(:'piece_unsourced', :'piece_b', :'piece_c', :'piece_d'));
select throws_ok(format('select public.publish_capsule(%L)', :'capsule_a'), '23514', null, 'curated work without a source is rejected');
select pg_temp.anon_as();
select is((select title from public.capsule_revisions where capsule_id=:'capsule_a'), 'Unpublished edit', 'failed publication leaves the live version stable');

select pg_temp.user_as('aaaaaaaa-5000-4000-8000-000000000001');
select public.save_capsule_draft(
  :'capsule_a', 'Inactive material', null, 'monograph', :'piece_a',
  pg_temp.composition_blocks(:'piece_a', :'piece_b', :'piece_c', :'piece_d'));
select pg_temp.root_as();
update public.visual_assets set status = 'removed' where id = '00000000-0000-4000-8000-000000005104';
select pg_temp.user_as('aaaaaaaa-5000-4000-8000-000000000001');
select throws_ok(format('select public.publish_capsule(%L)', :'capsule_a'), '23514', null,
  'publication rejects an inactive placed asset');
select pg_temp.root_as();
update public.visual_assets set status = 'active' where id = '00000000-0000-4000-8000-000000005104';

select pg_temp.user_as('aaaaaaaa-5000-4000-8000-000000000001');
select lives_ok(format('select public.unpublish_capsule(%L)', :'capsule_a'), 'owner can revoke publication');
select pg_temp.anon_as();
select is((select count(*)::int from public.capsules where id=:'capsule_a'), 0, 'unpublished Capsule is no longer readable');
select is((select count(*)::int from public.visual_assets where id='00000000-0000-4000-8000-000000005101'), 0, 'unpublish revokes new asset reads');
select is((select count(*)::int from storage.objects where name='aaaaaaaa-5000-4000-8000-000000000001/public.jpg'), 0, 'unpublish immediately blocks new signed URL requests');

select * from finish();
rollback;

-- Atomic Capsule document save. Self-contained and rolled back.
begin;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;

create function pg_temp.user_as(uid uuid) returns void language plpgsql as $fn$ begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $fn$;
create function pg_temp.root_as() returns void language plpgsql as $fn$ begin
  perform set_config('role', 'none', true); perform set_config('request.jwt.claims', '', true);
end $fn$;

insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-4000-4000-8000-000000000001', 'authenticated', 'authenticated', 'p4-a@test.local'),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-4000-4000-8000-000000000002', 'authenticated', 'authenticated', 'p4-b@test.local');
insert into public.visual_assets (id, user_id, storage_path) values
  ('00000000-0000-4000-8000-000000004101', 'aaaaaaaa-4000-4000-8000-000000000001', 'aaaaaaaa-4000-4000-8000-000000000001/a.jpg'),
  ('00000000-0000-4000-8000-000000004201', 'bbbbbbbb-4000-4000-8000-000000000002', 'bbbbbbbb-4000-4000-8000-000000000002/b.jpg');

select * from no_plan();
select pg_temp.user_as('aaaaaaaa-4000-4000-8000-000000000001');
select public.create_image_piece('00000000-0000-4000-8000-000000004101', 'Owned image') as piece_a \gset
select public.create_draft_capsule('phase-four', 'Initial title') as capsule_a \gset
select pg_temp.user_as('bbbbbbbb-4000-4000-8000-000000000002');
select public.create_image_piece('00000000-0000-4000-8000-000000004201', 'Private B image') as piece_b \gset

select pg_temp.user_as('aaaaaaaa-4000-4000-8000-000000000001');
select lives_ok(format($sql$
  select public.save_capsule_draft(
    %L, 'Edited title', 'A short deck', 'monograph', %L,
    jsonb_build_array(
      jsonb_build_object(
        'type','hero','variant','quiet','config','{}'::jsonb,
        'placements',jsonb_build_array(jsonb_build_object(
          'pieceId',%L,'focalX',0.25,'focalY',0.75,'cropMode','cover','altText','Owned image'))),
      jsonb_build_object(
        'type','palette','variant','swatches','config',jsonb_build_object('colors',jsonb_build_array('#211E1A','#F6F2EB')),
        'placements','[]'::jsonb))
  )
$sql$, :'capsule_a', :'piece_a', :'piece_a'), 'owner atomically saves a bounded draft document');

select pg_temp.root_as();
select is((select r.title from public.capsules c join public.capsule_revisions r on r.id=c.current_draft_revision_id where c.id=:'capsule_a'), 'Edited title', 'revision metadata saved');
select is((select count(*)::int from public.capsule_blocks b join public.capsules c on c.current_draft_revision_id=b.revision_id where c.id=:'capsule_a'), 2, 'ordered media and palette blocks saved');
select is((
  select b.config->'colors'->>0
  from public.capsule_blocks b
  join public.capsules c on c.current_draft_revision_id = b.revision_id
  where c.id = :'capsule_a' and b.block_type = 'palette'
), '#211E1A', 'authored palette config persists');
select is((select focal_x::text from public.capsule_block_pieces where piece_id=:'piece_a'), '0.25', 'focal crop saved');
select ok(
  (select c.updated_at >= r.updated_at
     from public.capsules c
     join public.capsule_revisions r on r.id=c.current_draft_revision_id
    where c.id=:'capsule_a'),
  'Capsule recency timestamp is advanced with its edited draft revision');

select pg_temp.user_as('aaaaaaaa-4000-4000-8000-000000000001');
select throws_ok(format($sql$
  select public.save_capsule_draft(
    %L, 'Attack title', null, 'poster', %L,
    jsonb_build_array(jsonb_build_object('type','hero','variant','type-over-image','config','{}'::jsonb,
      'placements',jsonb_build_array(jsonb_build_object('pieceId',%L,'focalX',0.5,'focalY',0.5,'cropMode','cover','altText','stolen')))))
$sql$, :'capsule_a', :'piece_b', :'piece_b'), '42501', null, 'cross-owner Piece placement is rejected');
select pg_temp.root_as();
select is((select r.title from public.capsules c join public.capsule_revisions r on r.id=c.current_draft_revision_id where c.id=:'capsule_a'), 'Edited title', 'failed replacement rolls metadata and document back atomically');

select * from finish();
rollback;

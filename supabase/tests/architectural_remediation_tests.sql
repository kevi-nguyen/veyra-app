-- Architectural remediation contracts: shared publication validator,
-- repairable provenance, and validate-before-write atomic commands.
begin;
create extension if not exists pgtap with schema extensions;

create function pg_temp.user_as(uid uuid) returns void language plpgsql as $fn$ begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $fn$;
create function pg_temp.root_as() returns void language plpgsql as $fn$ begin
  perform set_config('role', 'none', true); perform set_config('request.jwt.claims', '', true);
end $fn$;

insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-9900-4000-8000-000000000001', 'authenticated', 'authenticated', 'architecture-a@test.local'),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-9900-4000-8000-000000000002', 'authenticated', 'authenticated', 'architecture-b@test.local');
update public.profiles set username = 'architecturea', world_title = 'Before'
where id = 'aaaaaaaa-9900-4000-8000-000000000001';

insert into public.visual_assets (id, user_id, storage_path, origin_type) values
  ('00000000-0000-4000-8000-000000009901', 'aaaaaaaa-9900-4000-8000-000000000001', 'aaaaaaaa-9900-4000-8000-000000000001/source.jpg', 'curated');

select * from no_plan();
select pg_temp.user_as('aaaaaaaa-9900-4000-8000-000000000001');
select public.create_image_piece('00000000-0000-4000-8000-000000009901', 'Architecture source') as source_piece \gset
select public.create_draft_capsule('architecture-validator', 'Architecture validator') as validator_capsule \gset

select pg_temp.root_as();
insert into public.capsule_blocks (revision_id, block_type, position, variant, config)
select current_draft_revision_id, 'hero', 0, 'unsupported-layout', '{}'::jsonb
from public.capsules where id = :'validator_capsule';

select pg_temp.user_as('aaaaaaaa-9900-4000-8000-000000000001');
select throws_ok(
  format('select public.validate_capsule_revision(%L, %L)',
    (select current_draft_revision_id from public.capsules where id = :'validator_capsule'),
    'aaaaaaaa-9900-4000-8000-000000000001'),
  '23514', 'VEYRA_PUB_BLOCK_GRAMMAR',
  'the reusable validator emits a stable code for a malformed stored block');

select lives_ok(
  format('select public.update_piece_provenance(%L, %L::jsonb)', :'source_piece',
    '{"sourceUrl":"https://example.com/source","sourceCreatorName":"Creator"}'),
  'the owner repairs source data without replacing the Piece');
select is(
  (select source_url from public.visual_assets where id = '00000000-0000-4000-8000-000000009901'),
  'https://example.com/source', 'source repair persists');
select lives_ok(
  format('select public.update_piece_provenance(%L, %L::jsonb)', :'source_piece', '{"sourceCreatorName":null}'),
  'explicit null clears an optional source field');
select is(
  (select source_creator_name from public.visual_assets where id = '00000000-0000-4000-8000-000000009901'),
  null, 'cleared source field is null');

select pg_temp.user_as('bbbbbbbb-9900-4000-8000-000000000002');
select throws_ok(
  format('select public.update_piece_provenance(%L, %L::jsonb)', :'source_piece', '{"sourcePlatform":"stolen"}'),
  'P0002', 'Piece not found', 'a non-owner cannot repair another creator''s Piece');

select pg_temp.user_as('aaaaaaaa-9900-4000-8000-000000000001');
select throws_ok($sql$
  select public.save_world_settings('After', 'Manifesto', 'monograph', null, null,
    '#NOTHEX', null, null, 'editorial', 'system', 'fade')
$sql$, '22023', 'VEYRA_WORLD_COLOR', 'invalid settings reject the complete transaction');
select is(
  (select world_title from public.profiles where id = 'aaaaaaaa-9900-4000-8000-000000000001'),
  'Before', 'failed settings command does not partially update the profile');

select throws_ok($sql$
  select public.save_world_settings('After', 'Manifesto', null, null, null,
    null, null, null, 'editorial', 'system', 'fade')
$sql$, '22023', 'VEYRA_WORLD_GRAMMAR', 'null grammar values are rejected by the atomic command');
delete from public.world_settings
where user_id = 'aaaaaaaa-9900-4000-8000-000000000001';
select throws_ok($sql$
  insert into public.world_settings (user_id, theme_key)
  values ('aaaaaaaa-9900-4000-8000-000000000001', 'unsupported')
$sql$, '23514', null, 'direct owner inserts cannot bypass the theme grammar');
insert into public.world_settings (user_id)
values ('aaaaaaaa-9900-4000-8000-000000000001');
select is(
  (select concat_ws(',', theme_key, display_type_key, body_type_key, transition_style)
   from public.world_settings where user_id = 'aaaaaaaa-9900-4000-8000-000000000001'),
  'monograph,editorial,system,fade', 'profile provisioning persists every World grammar default');
select throws_ok($sql$
  update public.world_settings set display_type_key = 'unsupported'
  where user_id = 'aaaaaaaa-9900-4000-8000-000000000001'
$sql$, '23514', null, 'direct owner updates cannot bypass the display type grammar');
select throws_ok($sql$
  update public.world_settings set body_type_key = 'unsupported'
  where user_id = 'aaaaaaaa-9900-4000-8000-000000000001'
$sql$, '23514', null, 'direct owner updates cannot bypass the body type grammar');
select throws_ok($sql$
  update public.world_settings set transition_style = 'unsupported'
  where user_id = 'aaaaaaaa-9900-4000-8000-000000000001'
$sql$, '23514', null, 'direct owner updates cannot bypass the transition grammar');
select throws_ok($sql$
  update public.world_settings set theme_key = null
  where user_id = 'aaaaaaaa-9900-4000-8000-000000000001'
$sql$, '23502', null, 'direct owner updates cannot persist null grammar values');

select pg_temp.root_as();
insert into public.capsules (id, user_id, slug) values
  ('00000000-0000-4000-8000-000000009911', 'aaaaaaaa-9900-4000-8000-000000000001', 'presentation-own'),
  ('00000000-0000-4000-8000-000000009912', 'bbbbbbbb-9900-4000-8000-000000000002', 'presentation-other');
insert into public.profile_capsules (user_id, capsule_id, position, presentation_variant) values
  ('aaaaaaaa-9900-4000-8000-000000000001', '00000000-0000-4000-8000-000000009911', 0, 'standard');

select pg_temp.user_as('aaaaaaaa-9900-4000-8000-000000000001');
select throws_ok($sql$
  select public.save_capsule_presentations('[
    {"capsuleId":"00000000-0000-4000-8000-000000009911","presentationVariant":"divider"},
    {"capsuleId":"00000000-0000-4000-8000-000000009912","presentationVariant":"immersive"}
  ]'::jsonb)
$sql$, '42501', 'VEYRA_PRESENTATION_OWNERSHIP', 'one invalid presentation rejects the complete batch');
select is(
  (select presentation_variant from public.profile_capsules
    where capsule_id = '00000000-0000-4000-8000-000000009911'),
  'standard', 'failed presentation batch does not partially update earlier entries');

select * from finish();
rollback;

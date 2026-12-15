-- Atomic owner commands for World settings and presentation edits.

create or replace function public.save_world_settings(
  p_world_title text,
  p_manifesto text,
  p_theme_key text,
  p_cover_piece_id uuid,
  p_opening_capsule_id uuid,
  p_background_color text,
  p_text_color text,
  p_accent_color text,
  p_display_type_key text,
  p_body_type_key text,
  p_transition_style text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  perform 1 from public.profiles where id = v_user_id for update;
  if not found then raise exception 'Profile not found' using errcode = 'P0002'; end if;
  if char_length(coalesce(p_world_title, '')) > 120 or char_length(coalesce(p_manifesto, '')) > 1000 then
    raise exception 'VEYRA_WORLD_TEXT_BOUNDS' using errcode = '22023';
  end if;
  if p_theme_key not in ('monograph', 'journal', 'poster')
     or p_display_type_key not in ('editorial', 'modern')
     or p_body_type_key not in ('system', 'serif')
     or p_transition_style not in ('fade', 'none') then
    raise exception 'VEYRA_WORLD_GRAMMAR' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(array[p_background_color, p_text_color, p_accent_color]) color
    where color is not null and color !~ '^#[0-9a-fA-F]{6}$'
  ) then raise exception 'VEYRA_WORLD_COLOR' using errcode = '22023'; end if;
  if p_cover_piece_id is not null and not public.owns_piece(p_cover_piece_id) then
    raise exception 'VEYRA_WORLD_COVER' using errcode = '42501';
  end if;
  if p_opening_capsule_id is not null and not exists (
    select 1 from public.capsules c where c.id = p_opening_capsule_id and c.user_id = v_user_id
      and c.status = 'active' and c.current_published_revision_id is not null
  ) then raise exception 'VEYRA_WORLD_OPENING' using errcode = '42501'; end if;

  update public.profiles set world_title = nullif(trim(coalesce(p_world_title, '')), ''),
    manifesto = nullif(trim(coalesce(p_manifesto, '')), '') where id = v_user_id;
  insert into public.world_settings (
    user_id, theme_key, cover_piece_id, opening_capsule_id, background_color, text_color,
    accent_color, display_type_key, body_type_key, transition_style
  ) values (
    v_user_id, p_theme_key, p_cover_piece_id, p_opening_capsule_id, p_background_color, p_text_color,
    p_accent_color, p_display_type_key, p_body_type_key, p_transition_style
  ) on conflict (user_id) do update set
    theme_key = excluded.theme_key, cover_piece_id = excluded.cover_piece_id,
    opening_capsule_id = excluded.opening_capsule_id, background_color = excluded.background_color,
    text_color = excluded.text_color, accent_color = excluded.accent_color,
    display_type_key = excluded.display_type_key, body_type_key = excluded.body_type_key,
    transition_style = excluded.transition_style;
end;
$$;
revoke all on function public.save_world_settings(text, text, text, uuid, uuid, text, text, text, text, text, text) from public;
grant execute on function public.save_world_settings(text, text, text, uuid, uuid, text, text, text, text, text, text) to authenticated, service_role;

create or replace function public.save_capsule_presentations(p_presentations jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_user_id uuid := auth.uid(); v_item jsonb;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  perform 1 from public.profiles where id = v_user_id for update;
  if p_presentations is null or jsonb_typeof(p_presentations) <> 'array' or jsonb_array_length(p_presentations) > 100 then
    raise exception 'VEYRA_PRESENTATION_PAYLOAD' using errcode = '22023';
  end if;
  if (select count(*) from jsonb_array_elements(p_presentations)) <>
     (select count(distinct value->>'capsuleId') from jsonb_array_elements(p_presentations)) then
    raise exception 'VEYRA_PRESENTATION_DUPLICATE' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_presentations) item
    where item->>'presentationVariant' not in ('standard', 'divider', 'immersive')
      or not exists (
        select 1 from public.profile_capsules pc
        join public.capsules c on c.id = pc.capsule_id
        where pc.user_id = v_user_id and pc.capsule_id = (item->>'capsuleId')::uuid and c.user_id = v_user_id
      )
  ) then raise exception 'VEYRA_PRESENTATION_OWNERSHIP' using errcode = '42501'; end if;
  for v_item in select value from jsonb_array_elements(p_presentations) loop
    update public.profile_capsules set presentation_variant = v_item->>'presentationVariant'
    where user_id = v_user_id and capsule_id = (v_item->>'capsuleId')::uuid;
  end loop;
end;
$$;
revoke all on function public.save_capsule_presentations(jsonb) from public;
grant execute on function public.save_capsule_presentations(jsonb) to authenticated, service_role;

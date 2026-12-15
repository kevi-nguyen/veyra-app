-- Constrain direct writes to the World presentation grammar.

-- Normalize existing rows before adding closed-vocabulary constraints.
update public.world_settings
set theme_key = case when theme_key in ('monograph', 'journal', 'poster') then theme_key else 'monograph' end,
    display_type_key = case when display_type_key in ('editorial', 'modern') then display_type_key else 'editorial' end,
    body_type_key = case when body_type_key in ('system', 'serif') then body_type_key else 'system' end,
    transition_style = case when transition_style in ('fade', 'none') then transition_style else 'fade' end
where theme_key is null or theme_key not in ('monograph', 'journal', 'poster')
   or display_type_key is null or display_type_key not in ('editorial', 'modern')
   or body_type_key is null or body_type_key not in ('system', 'serif')
   or transition_style is null or transition_style not in ('fade', 'none');

alter table public.world_settings
  alter column theme_key set default 'monograph',
  alter column theme_key set not null,
  alter column display_type_key set default 'editorial',
  alter column display_type_key set not null,
  alter column body_type_key set default 'system',
  alter column body_type_key set not null,
  alter column transition_style set default 'fade',
  alter column transition_style set not null,
  add constraint world_settings_theme_key_allowed
    check (theme_key in ('monograph', 'journal', 'poster')),
  add constraint world_settings_display_type_key_allowed
    check (display_type_key in ('editorial', 'modern')),
  add constraint world_settings_body_type_key_allowed
    check (body_type_key in ('system', 'serif')),
  add constraint world_settings_transition_style_allowed
    check (transition_style in ('fade', 'none'));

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
  if p_theme_key is null or p_theme_key not in ('monograph', 'journal', 'poster')
     or p_display_type_key is null or p_display_type_key not in ('editorial', 'modern')
     or p_body_type_key is null or p_body_type_key not in ('system', 'serif')
     or p_transition_style is null or p_transition_style not in ('fade', 'none') then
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

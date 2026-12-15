-- Avatar paths are public profile data, but the referenced media object must
-- stay scoped to that profile owner's folder. Apply this as a forward
-- migration as well as encoding it in the original policies so databases
-- that already ran migrations 0002–0003 receive the security fix.

drop policy "profiles_update_own" on public.profiles;

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (
    id = (select auth.uid())
    and (
      avatar_path is null
      or (storage.foldername(avatar_path))[1] = id::text
    )
  );

drop policy "media_select" on storage.objects;

create policy "media_select" on storage.objects
  for select to anon, authenticated
  using (
    bucket_id = 'media'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or public.is_admin()
      or exists (
        select 1
        from public.profiles p
        where p.avatar_path = name
          and (storage.foldername(p.avatar_path))[1] = p.id::text
      )
      or exists (
        select 1 from public.visual_assets a
        where a.storage_path = name
          and a.status = 'active'
          and public.asset_publicly_placed(a.id)
      )
    )
  );

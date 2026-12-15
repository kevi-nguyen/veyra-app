-- Private media bucket and storage policies.
--
-- Approval #3: ONE private bucket for everything (assets + avatars); all
-- reads go through signed URLs. Creating a signed URL requires the caller to
-- pass the SELECT policy on storage.objects, so the read policy below is
-- what actually gates cross-user access (step 9 acceptance: a second account
-- can sign URLs for a public capsule's images).
--
-- Path convention (step 9 must follow it):
--   <user_id>/<filename>   — first folder = owner's auth.uid()
-- visual_assets.storage_path and profiles.avatar_path store the object
-- `name` exactly (bucket-relative, no bucket prefix).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media',
  'media',
  false,
  10485760, -- 10 MB cap per §7.4
  array['image/jpeg', 'image/png', 'image/heic', 'image/heif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Storage read policy joins profiles on avatar_path per object row.
create index profiles_avatar_path_idx on public.profiles (avatar_path);

-- Read: owner, admin, any profile avatar (profiles are public), or an asset
-- that is publicly placed (public capsule/post/board/cover — see
-- asset_publicly_placed in 0002). anon is included so the Next.js public web
-- (step 16) can generate signed URLs under the anon key.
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
          -- A profile may only make objects in its owner's folder public.
          -- This prevents a user from pinning another user's path as theirs.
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

-- Writes: only into your own folder.
create policy "media_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "media_update_own" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "media_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

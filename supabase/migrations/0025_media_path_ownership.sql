-- Validate existing rows as well as future writes before trusting this mapping.
alter table public.visual_assets add constraint visual_assets_owner_path
  check (storage_path like user_id::text || '/_%'
    and storage_path !~ '(^|/)[.]{1,2}(/|$)');

-- Quarantine stale work without touching the associated object.
update public.media_cleanup_jobs
set state = 'failed', claimed_at = null, last_error = 'Invalid owner folder'
where state in ('pending', 'processing') and storage_path is not null
  and (owner_id is null or storage_path not like owner_id::text || '/_%'
    or storage_path ~ '(^|/)[.]{1,2}(/|$)');

-- Read only object names, including nested files. Deletion goes through Storage.
create function public.account_media_batch(p_owner uuid)
returns table (name text)
language sql stable security definer set search_path = ''
as $$
  select o.name from storage.objects o
  where o.bucket_id = 'media' and o.name like p_owner::text || '/%'
  order by o.name limit 100;
$$;
revoke all on function public.account_media_batch(uuid) from public, anon, authenticated;
grant execute on function public.account_media_batch(uuid) to service_role;

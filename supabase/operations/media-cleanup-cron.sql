-- Operational template only: intentionally outside supabase/migrations.
-- Run in Supabase SQL Editor after replacing both placeholders. Vault keeps the
-- service-role credential out of source-controlled cron definitions.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

select vault.create_secret(
  'https://PROJECT_REF.supabase.co/functions/v1/media-cleanup-worker',
  'media_cleanup_worker_url',
  'Veyra media cleanup worker URL'
)
where not exists (
  select 1 from vault.decrypted_secrets where name = 'media_cleanup_worker_url'
);

select vault.create_secret(
  'REPLACE_WITH_LEGACY_SERVICE_ROLE_JWT',
  'media_cleanup_worker_secret',
  'Legacy service-role JWT for the Veyra cleanup worker'
)
where not exists (
  select 1 from vault.decrypted_secrets where name = 'media_cleanup_worker_secret'
);

select cron.schedule(
  'veyra-media-cleanup',
  '*/10 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'media_cleanup_worker_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', (
        select decrypted_secret from vault.decrypted_secrets where name = 'media_cleanup_worker_secret'
      ),
      'Authorization', 'Bearer ' || (
        select decrypted_secret from vault.decrypted_secrets where name = 'media_cleanup_worker_secret'
      )
    ),
    body := '{}'::jsonb
  );
  $$
);

-- Verification:
-- select * from cron.job where jobname = 'veyra-media-cleanup';
-- select * from cron.job_run_details where jobid = (
--   select jobid from cron.job where jobname = 'veyra-media-cleanup'
-- ) order by start_time desc limit 10;
--
-- Disable without deleting Vault secrets:
-- select cron.unschedule('veyra-media-cleanup');

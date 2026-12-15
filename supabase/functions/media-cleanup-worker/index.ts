/**
 * Media cleanup worker.
 *
 * Drains the media_cleanup_jobs outbox (0011) that the enqueue trigger fills
 * when a Piece/image binding is deleted. For each job it deletes the storage
 * object and the now-unreferenced visual_asset, idempotently and with retry.
 *
 * The gateway verifies the bearer JWT, then this function requires its
 * `service_role` claim. Invoke from Supabase cron or an administrator.
 *
 * Safety: asset_is_orphaned is the delete decision. A visual_asset can still be
 * referenced by another Piece or a remix lineage, so the worker never deletes
 * a referenced asset. Re-running is safe: a missing object or an already-gone
 * asset is treated as success.
 *
 * This worker does NOT replace the account-deletion folder purge (delete-account
 * removes the owner's whole folder). The outbox handles per-Piece deletions.
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const BUCKET = 'media';
const BATCH_SIZE = 50;
// Bound total work per invocation so a huge backlog can't run unbounded; cron
// calls again for the rest.
const MAX_BATCHES = 20;

type CleanupJob = {
  id: string;
  owner_id: string | null;
  asset_id: string | null;
  piece_id: string | null;
  storage_path: string | null;
  state: string;
  attempts: number;
};

function json(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function jwtRole(token: string): string | null {
  try {
    const encoded = token.split('.')[1];
    if (!encoded) return null;
    const base64 = encoded
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(encoded.length / 4) * 4, '=');
    const claims = JSON.parse(atob(base64)) as { role?: unknown };
    return typeof claims.role === 'string' ? claims.role : null;
  } catch {
    return null;
  }
}

/** Mark a job done; throws on a failed write so the caller can retry it. */
async function markDone(admin: SupabaseClient, jobId: string): Promise<void> {
  const { error } = await admin
    .from('media_cleanup_jobs')
    // Clear the lease: claimed_at is a live-'processing' marker (0011), NULL for
    // done/failed/pending rows.
    .update({ state: 'done', completed_at: new Date().toISOString(), claimed_at: null })
    .eq('id', jobId);
  if (error) {
    throw error;
  }
}

async function markRetry(admin: SupabaseClient, job: CleanupJob, message: string): Promise<void> {
  const attempts = job.attempts + 1;
  const { error } = await admin
    .from('media_cleanup_jobs')
    .update({
      state: attempts >= 5 ? 'failed' : 'pending',
      attempts,
      last_error: message.slice(0, 500),
      // Release the lease: the row leaves 'processing', so claimed_at must go
      // NULL to hold the 0011 invariant (and let the pending index apply).
      claimed_at: null,
    })
    .eq('id', job.id);
  // Last resort: if even the retry write fails we cannot record it here. The row
  // stays 'processing'; claim_media_cleanup_jobs reclaims it once its lease
  // expires, so the job is not stranded. Just surface it for observability.
  if (error) {
    console.error('media-cleanup-worker: markRetry write failed', job.id, error.message);
  }
}

/**
 * Delete the storage object + the unreferenced asset for one claimed job. Never
 * throws: every failure path (including a failed markDone) funnels into
 * markRetry so one bad job cannot abort the batch loop.
 */
async function processJob(admin: SupabaseClient, job: CleanupJob): Promise<void> {
  try {
    // No captured path (e.g. the asset was already gone in an account cascade) —
    // the folder purge covers that case; nothing for the outbox to delete.
    if (!job.storage_path || !job.asset_id) {
      await markDone(admin, job.id);
      return;
    }

    if (
      !job.owner_id ||
      !job.storage_path.startsWith(job.owner_id + '/') ||
      job.storage_path.length <= job.owner_id.length + 1 ||
      job.storage_path.split('/').some((part) => part === '.' || part === '..')
    ) {
      throw new Error('Invalid owner folder');
    }

    const { data: orphaned, error: orphanError } = await admin.rpc('asset_is_orphaned', {
      p_asset: job.asset_id,
    });
    if (orphanError) {
      throw orphanError;
    }

    // Still referenced elsewhere (a remix child's lineage or another Piece):
    // leave the object in place.
    if (typeof orphaned !== 'boolean') throw new Error('Missing orphan check result');
    if (orphaned === false) {
      await markDone(admin, job.id);
      return;
    }

    const { error: removeError } = await admin.storage.from(BUCKET).remove([job.storage_path]);
    // A missing object is success (idempotent re-run); other errors retry.
    if (removeError && !/not.?found|does not exist/i.test(removeError.message)) {
      throw removeError;
    }

    // Cascades to visual_asset_ai_meta; asset_is_orphaned already ruled out any
    // reference whose FK cascade would corrupt live content.
    const { error: assetError } = await admin.from('visual_assets').delete().eq('id', job.asset_id);
    if (assetError) {
      throw assetError;
    }

    await markDone(admin, job.id);
  } catch (caught) {
    await markRetry(admin, job, caught instanceof Error ? caught.message : String(caught));
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const authorization = req.headers.get('Authorization') ?? '';
  const bearer = authorization.replace(/^Bearer\s+/i, '');
  if (!serviceRoleKey || jwtRole(bearer) !== 'service_role') {
    return json({ error: 'Forbidden' }, 403);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let claimed = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const { data: jobs, error } = await admin.rpc('claim_media_cleanup_jobs', { p_limit: BATCH_SIZE });
    if (error) {
      console.error('media-cleanup-worker: claim failed', error);
      return json({ error: 'Failed to claim jobs', claimed }, 500);
    }
    const batchJobs = (jobs ?? []) as CleanupJob[];
    if (batchJobs.length === 0) {
      break;
    }
    claimed += batchJobs.length;
    for (const job of batchJobs) {
      await processJob(admin, job);
    }
    if (batchJobs.length < BATCH_SIZE) {
      break;
    }
  }

  return json({ success: true, claimed }, 200);
});

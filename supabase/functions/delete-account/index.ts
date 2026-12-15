/**
 * Server-side account deletion (required for UGC
 * apps). Deletes the caller's storage objects, then the auth user; every
 * data row cascades from auth.users via profiles.
 *
 * Invoked from the app with the user's JWT:
 *   supabase.functions.invoke('delete-account')
 *
 * The gateway verifies the JWT shape (verify_jwt = true in config.toml), but
 * the anon key alone passes that check — getUser() below is the real gate.
 */
import { createClient } from 'npm:@supabase/supabase-js@2';

const BUCKET = 'media';
const MAX_DELETE_BATCHES = 20;

function json(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  // Identify the caller from their JWT; only a real signed-in user may pass.
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser();
  if (userError || !user) {
    return json({ error: 'Not authenticated' }, 401);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Re-read the first batch after each removal so retries resume at the next file.
  for (let batch = 0; ; batch++) {
    const { data: files, error: listError } = await admin.rpc('account_media_batch', { p_owner: user.id });
    if (listError || !Array.isArray(files)) {
      console.error('delete-account: storage list failed', listError);
      return json({ error: 'Failed to delete account data' }, 500);
    }
    if (files.length === 0) break;
    if (batch === MAX_DELETE_BATCHES) {
      return json({ error: 'Account cleanup in progress. Retry deletion.' }, 503);
    }
    const paths = files.map((file) => file.name);
    if (!paths.every((path) => typeof path === 'string' && path.startsWith(user.id + '/'))) {
      return json({ error: 'Invalid account media path' }, 500);
    }
    const { error: removeError } = await admin.storage.from(BUCKET).remove(paths);
    if (removeError) {
      console.error('delete-account: storage remove failed', removeError);
      return json({ error: 'Failed to delete account data' }, 500);
    }
  }

  // Deleting the auth user cascades to profiles and every user-owned table.
  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteError) {
    console.error('delete-account: deleteUser failed', deleteError);
    return json({ error: 'Failed to delete account' }, 500);
  }

  return json({ success: true }, 200);
});

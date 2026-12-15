import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import WebSocket from 'ws';

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
assert(url && anonKey && serviceKey, 'SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY are required.');

const options = {
  auth: { persistSession: false, autoRefreshToken: false },
  realtime: { transport: WebSocket },
};
const admin = createClient(url, serviceKey, options);
const token = Date.now().toString(36);
const email = `delete-account-${token}@test.local`;
const password = `Delete-${token}-pass`;
let userId;
let storagePath;
let deleted = false;

try {
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;
  userId = created.data.user.id;
  storagePath = `${userId}/nested/deeper/delete-account-smoke.jpg`;

  const owner = createClient(url, anonKey, options);
  const signedIn = await owner.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;

  const upload = await owner.storage.from('media').upload(storagePath, new Uint8Array([255, 216, 255, 217]), {
    contentType: 'image/jpeg',
  });
  if (upload.error) throw upload.error;

  const invoked = await owner.functions.invoke('delete-account', { method: 'POST' });
  if (invoked.error) throw invoked.error;
  assert.equal(invoked.data?.success, true, 'delete-account did not return success.');
  deleted = true;

  const lookup = await admin.auth.admin.getUserById(userId);
  assert(lookup.error || !lookup.data.user, 'Deleted auth user is still present.');
  const remaining = await admin.storage.from('media').list(userId, { limit: 100 });
  if (remaining.error) throw remaining.error;
  assert.equal(remaining.data.length, 0, 'Account folder still contains storage objects.');

  console.log('Hosted delete-account Edge Function smoke passed.');
} finally {
  if (!deleted && storagePath) await admin.storage.from('media').remove([storagePath]);
  if (!deleted && userId) await admin.auth.admin.deleteUser(userId);
}

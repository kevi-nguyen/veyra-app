import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const supabase = process.env.SUPABASE_BIN ?? 'supabase';
const projectRef = process.env.SUPABASE_PROJECT_REF ?? readFileSync('supabase/.temp/project-ref', 'utf8').trim();
const result = JSON.parse(
  execFileSync(supabase, ['projects', 'api-keys', '--project-ref', projectRef, '--reveal'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1' },
  }),
);
const anonKey = result.keys.find((key) => key.id === 'anon')?.api_key;
const serviceRoleKey = result.keys.find((key) => key.id === 'service_role')?.api_key;
assert(anonKey && serviceRoleKey, 'The hosted anon/service-role keys are unavailable.');

const endpoint = `https://${projectRef}.supabase.co/functions/v1/media-cleanup-worker`;
const denied = await fetch(endpoint, {
  method: 'POST',
  headers: { Authorization: `Bearer ${anonKey}`, 'Content-Type': 'application/json' },
  body: '{}',
});
assert(denied.status === 401 || denied.status === 403, `Anon cleanup request was not denied (${denied.status}).`);

const response = await fetch(endpoint, {
  method: 'POST',
  headers: { Authorization: `Bearer ${serviceRoleKey}`, 'Content-Type': 'application/json' },
  body: '{}',
});
const body = await response.json();
assert(response.ok && body.success === true, `Cleanup worker failed (${response.status}): ${body.error ?? 'unknown'}.`);
console.log(`Hosted media cleanup completed; claimed ${body.claimed} job(s).`);

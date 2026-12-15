import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const supabase = process.env.SUPABASE_BIN ?? 'supabase';
const projectRef = process.env.SUPABASE_PROJECT_REF ?? readFileSync('supabase/.temp/project-ref', 'utf8').trim();
assert(/^[a-z]{20}$/.test(projectRef), 'A valid SUPABASE_PROJECT_REF or linked project is required.');

const cliEnv = { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1' };
const result = JSON.parse(
  execFileSync(supabase, ['projects', 'api-keys', '--project-ref', projectRef], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: cliEnv,
  }),
);
const anonKey = result.keys.find((key) => key.id === 'anon')?.api_key;
const serviceKey = result.keys.find((key) => key.id === 'service_role')?.api_key;
assert(anonKey && serviceKey, 'Hosted anon/service-role keys are unavailable.');

const smokeEnv = {
  ...process.env,
  SUPABASE_URL: `https://${projectRef}.supabase.co`,
  SUPABASE_ANON_KEY: anonKey,
  SUPABASE_SERVICE_ROLE_KEY: serviceKey,
};
for (const script of [
  'supabase/tests/piece_smoke.mjs',
  'supabase/tests/publication_smoke.mjs',
  'supabase/tests/hosted_delete_account_smoke.mjs',
  'supabase/tests/hosted_worlds_smoke.mjs',
]) {
  execFileSync(process.execPath, [script], { stdio: 'inherit', env: smokeEnv });
}

console.log('All hosted backend smokes passed.');

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const supabase = process.env.SUPABASE_BIN ?? 'supabase';
const env = { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1' };

function run(args) {
  return execFileSync(supabase, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env,
  });
}

const migrations = JSON.parse(run(['migration', 'list', '--linked'])).migrations;
const remote = new Set(migrations.filter((row) => row.remote).map((row) => row.remote));

for (let number = 1; number <= 25; number += 1) {
  const version = String(number).padStart(4, '0');
  assert(remote.has(version), `Hosted migration ${version} is missing.`);
}

const functions = JSON.parse(run(['functions', 'list'])).functions;
for (const name of ['delete-account', 'media-cleanup-worker']) {
  const fn = functions.find((candidate) => candidate.slug === name);
  assert(fn?.status === 'ACTIVE', `Hosted function ${name} is not active.`);
}

console.log('Canonical hosted release verified.');

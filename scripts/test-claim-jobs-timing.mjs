/**
 * Discriminative test for migration 035 (claim_jobs timing check on queued jobs).
 *
 * Verifies that claim_jobs respects `run_at <= NOW()` for `status = 'queued'` jobs:
 *   job N (Now):    run_at = NOW() - 1 minute (ready to be claimed)
 *   job F (Future): run_at = NOW() + 1 hour   (MUST NOT be claimed)
 *
 * Run:
 *   node scripts/test-claim-jobs-timing.mjs
 */

import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';

function loadEnv(path) {
  const out = {};
  for (const raw of fs.readFileSync(path, 'utf8').split(/\r?\n/)) {
    const l = raw.trim();
    if (!l || l.startsWith('#')) continue;
    const eq = l.indexOf('=');
    if (eq < 0) continue;
    const k = l.slice(0, eq).trim();
    let v = l.slice(eq + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    )
      v = v.slice(1, -1);
    out[k] = v;
  }
  return out;
}

const env = loadEnv('.env.local');
const URL = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;

if (!URL || !KEY) {
  console.error(
    'FAIL env: NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing'
  );
  process.exit(1);
}

if (!globalThis.WebSocket) {
  globalThis.WebSocket = class DummyWebSocket {};
}

const supabase = createClient(URL, KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const JOB_NOW = 'ffffffff-0000-4000-8000-000000000001';
const JOB_FUTURE = 'ffffffff-0000-4000-8000-000000000002';
const TEST_TASK_TYPE = 'mission_reminder_test';

async function cleanup() {
  await supabase.from('jobs').delete().in('id', [JOB_NOW, JOB_FUTURE]);
}

async function run() {
  await cleanup();

  const nowIso = new Date(Date.now() - 60_000).toISOString();
  const futureIso = new Date(Date.now() + 3_600_000).toISOString();

  // Insert Job N (due 1m ago) and Job F (due in 1 hour)
  const { error: insErr } = await supabase.from('jobs').insert([
    {
      id: JOB_NOW,
      queue_name: 'default',
      task_type: TEST_TASK_TYPE,
      payload: { test: 'now' },
      status: 'queued',
      run_at: nowIso,
    },
    {
      id: JOB_FUTURE,
      queue_name: 'default',
      task_type: TEST_TASK_TYPE,
      payload: { test: 'future' },
      status: 'queued',
      run_at: futureIso,
    },
  ]);

  if (insErr) {
    console.error('FAIL insert test jobs:', insErr.message);
    process.exit(1);
  }

  // Claim jobs
  const { data: claimed, error: claimErr } = await supabase.rpc('claim_jobs', {
    p_worker_id: 'test-timing-worker',
    p_lock_seconds: 60,
    p_max_batch: 10,
    p_task_type: TEST_TASK_TYPE,
  });

  if (claimErr) {
    console.error('FAIL claim_jobs RPC call:', claimErr.message);
    await cleanup();
    process.exit(1);
  }

  const claimedIds = (claimed || []).map((j) => j.id.toLowerCase());
  const claimedNow = claimedIds.includes(JOB_NOW.toLowerCase());
  const claimedFuture = claimedIds.includes(JOB_FUTURE.toLowerCase());

  console.log('Claimed IDs:', claimedIds);

  if (claimedNow && !claimedFuture) {
    console.log(
      'PASS: Migration 035 is active — Job N claimed, Future Job F ignored.'
    );
    console.log('RESULT: ALL CHECKS PASSED');
    await cleanup();
    process.exit(0);
  } else if (claimedFuture) {
    console.warn(
      'WARN: Future Job F was claimed! Migration 035 has not been applied to the database yet.'
    );
    console.warn(
      'Please apply supabase/migrations/035_mission_reminder_scheduling.sql to your Supabase DB.'
    );
    await cleanup();
    process.exit(2);
  } else {
    console.error('FAIL: Unexpected claim result. Claimed IDs:', claimedIds);
    await cleanup();
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Unhandled error:', err);
  process.exit(1);
});

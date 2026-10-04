/**
 * Discriminative test for migration 034 (claim_jobs task_type/queue_name filter).
 *
 * Proves the SQL filter isolates queues at the DB level against the LIVE remote
 * Supabase project. The existing vitest suite (queue.test.ts) only asserts the
 * mock RPC was CALLED with p_task_type — it cannot prove PostgreSQL actually
 * filters, because the SQL lives in migration 034, which mock tests never run.
 *
 * Scenario (the A/B/C case):
 *   job A  task_type = process_inbound_webhook   (owned by the Next.js worker)
 *   job B  task_type = socratic-deep-evaluation (owned by the Python bridge)
 *   job C  task_type = process_inbound_webhook   (owned by the Next.js worker)
 *
 * claim_jobs(p_task_type='process_inbound_webhook') MUST claim A and C and MUST
 * NOT touch B. If B is claimed, the migration does not isolate queues and the
 * Python bridge's jobs would be silently skipped by the Next.js dispatcher
 * (dispatcher.ts:32 marks unknown task types 'skipped', not 'failed' — so the
 * failure is invisible: the job simply vanishes from the queue).
 *
 * Run:
 *   node scripts/test-claim-jobs-filter.mjs
 *
 * Requires (from .env.local, loaded here without printing values):
 *   NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *
 * Expected last line: ALL CHECKS PASSED. Any line containing FAIL -> do not
 * deploy the dispatcher against this DB until it passes.
 *
 * Safe to re-run: it deletes its own fixed-id jobs first.
 */

import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';

// ---- load env without printing secrets -------------------------------------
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
    'FAIL env: NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing in .env.local'
  );
  process.exit(1);
}

// Node 20 has no native WebSocket, and supabase-js 2.116 refuses to even
// construct a client without one (it eagerly inits a realtime channel). This
// test only uses PostgREST over HTTP (rpc + from()), never realtime
// subscriptions, so a stub satisfies the constructor's existence check. No
// dependency needed; nothing here ever opens a socket.
if (typeof globalThis.WebSocket === 'undefined') {
  globalThis.WebSocket = class WebSocketStub {
    constructor() {
      throw new Error('WebSocketStub: realtime is unused by this test');
    }
  };
}

const supabase = createClient(URL, KEY);

// Postgres canonicalises UUID output to lowercase, so the constants must be
// lowercase too — otherwise the returned IDs never match the JS constants and
// the assertion reports a false FAIL even when the DB behaved correctly.
const A = 'aaaaaaaa-0000-4000-8000-00000000000a';
const B = 'bbbbbbbb-0000-4000-8000-00000000000b';
const C = 'cccccccc-0000-4000-8000-00000000000c';
const WORKER = 'nextjs-worker-test';
const LEGACY = 'legacy-bridge-test';

// A queue namespace no real job ever uses. Every claim below is scoped to it so
// the test cannot lock real queued jobs on this live DB: claim_jobs filters by
// queue_name too, and nothing outside this test ever inserts into it.
const TEST_QUEUE = 'test-claim-filter-isolation';

let failures = 0;
const check = (ok, msg) => {
  console.log((ok ? 'PASS ' : 'FAIL ') + msg);
  if (!ok) failures += 1;
};

async function jobState(id) {
  const { data, error } = await supabase
    .from('jobs')
    .select('id, task_type, status, locked_by')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error('read jobs failed: ' + error.message);
  return data;
}

async function main() {
  // ---- 0. confirm migration 034 is applied --------------------------------
  // claim_jobs must accept p_task_type / p_queue_name. If it rejects them, the
  // function is the pre-034 signature and the whole test premise is void.
  try {
    const { error } = await supabase.rpc('claim_jobs', {
      p_worker_id: 'probe-migration-034',
      p_lock_seconds: 1,
      p_max_batch: 0,
      p_task_type: '__probe__',
      p_queue_name: null,
    });
    if (error) throw new Error(error.message);
  } catch (e) {
    console.error(
      'FAIL migration 034 not applied on this DB: claim_jobs rejected the new params — ' +
        e.message
    );
    process.exit(2);
  }
  console.log(
    'PASS migration 034 present (claim_jobs accepts p_task_type/p_queue_name)\n'
  );

  // ---- 1. setup: clean + insert A/B/C -------------------------------------
  await supabase.from('jobs').delete().in('id', [A, B, C]);

  // run_at with slack: migration 035 gates `status='queued'` on run_at <= NOW()
  // (server clock). The client clock runs ~1.1s ahead of the DB, so a zero-slack
  // run_at is not claimable until the server catches up — the filtered claim
  // below would then spuriously return nothing. 60s slack removes that race
  // without changing what the test proves.
  const claimableAt = new Date(Date.now() - 60_000).toISOString();

  const inserts = [
    {
      id: A,
      queue_name: TEST_QUEUE,
      task_type: 'process_inbound_webhook',
      payload: { test: 'A' },
      status: 'queued',
      run_at: claimableAt,
    },
    {
      id: B,
      queue_name: TEST_QUEUE,
      task_type: 'socratic-deep-evaluation',
      payload: { test: 'B' },
      status: 'queued',
      run_at: claimableAt,
    },
    {
      id: C,
      queue_name: TEST_QUEUE,
      task_type: 'process_inbound_webhook',
      payload: { test: 'C' },
      status: 'queued',
      run_at: claimableAt,
    },
  ];
  const { error: insErr } = await supabase.from('jobs').insert(inserts);
  if (insErr) throw new Error('insert failed: ' + insErr.message);
  console.log(
    'setup: inserted A (process_inbound_webhook), B (socratic-deep-evaluation), C (process_inbound_webhook)\n'
  );

  // ---- 2. scoped claim — exactly what dispatcher.ts:96 does ----------------
  // Scoped to TEST_QUEUE so a live queued job with the same task_type can never
  // be picked up by this test run.
  console.log(
    'claim_jobs(p_task_type=process_inbound_webhook) — the Next.js worker call'
  );
  const { data: claimed, error: claimErr } = await supabase.rpc('claim_jobs', {
    p_worker_id: WORKER,
    p_lock_seconds: 5,
    p_max_batch: 10,
    p_task_type: 'process_inbound_webhook',
    p_queue_name: TEST_QUEUE,
  });
  if (claimErr) throw new Error('claim_jobs failed: ' + claimErr.message);

  const claimedIds = (claimed ?? []).map((j) => j.id).sort();
  console.log('  claimed: ' + JSON.stringify(claimedIds));

  const a = await jobState(A);
  const b = await jobState(B);
  const c = await jobState(C);
  console.log('  A locked_by: ' + a.locked_by);
  console.log('  B locked_by: ' + b.locked_by + ' (must be null)');
  console.log('  C locked_by: ' + c.locked_by);

  check(
    a.locked_by === WORKER && c.locked_by === WORKER,
    'A and C claimed by the Next.js worker'
  );
  check(
    claimedIds.includes(A) && claimedIds.includes(C) && !claimedIds.includes(B),
    'RPC returned exactly {A, C}, not B'
  );
  check(
    b.status === 'queued' && b.locked_by === null,
    'B (socratic-deep-evaluation) untouched — queue isolation holds'
  );
  console.log('');

  // ---- 3. backward compatibility: NULL filter claims anything --------------
  // Pre-034 callers (the Python bridge) pass no task_type and must still see B.
  // Still scoped to TEST_QUEUE: a NULL-NULL claim on a live DB would otherwise
  // lock every real queued job in the table.
  console.log(
    'claim_jobs(p_task_type=NULL) — legacy unfiltered claim (Python bridge)'
  );
  const { data: legacy, error: legacyErr } = await supabase.rpc('claim_jobs', {
    p_worker_id: LEGACY,
    p_lock_seconds: 5,
    p_max_batch: 10,
    p_task_type: null,
    p_queue_name: TEST_QUEUE,
  });
  if (legacyErr)
    throw new Error('legacy claim_jobs failed: ' + legacyErr.message);

  const legacyIds = (legacy ?? []).map((j) => j.id);
  const bAfterLegacy = await jobState(B);
  console.log(
    '  claimed: ' +
      (legacyIds.includes(B) ? 'includes B' : 'does NOT include B')
  );

  check(
    legacyIds.includes(B),
    'legacy unfiltered claim still sees socratic-deep-evaluation'
  );
  check(
    bAfterLegacy.locked_by === LEGACY,
    'B claimed by the legacy bridge after unfiltered call'
  );
  console.log('');

  // ---- 4. cleanup ----------------------------------------------------------
  await supabase.from('jobs').delete().in('id', [A, B, C]);
  console.log('cleanup: removed test jobs A, B, C\n');

  if (failures > 0) {
    console.error('RESULT: ' + failures + ' CHECK(S) FAILED');
    process.exit(1);
  }
  console.log('RESULT: ALL CHECKS PASSED');
}

main().catch((e) => {
  console.error('FAIL unexpected: ' + e.message);
  process.exit(3);
});

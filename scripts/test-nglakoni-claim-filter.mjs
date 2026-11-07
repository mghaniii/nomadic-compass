/**
 * Discriminative test for migration 036 (nglakoni_claim task_type whitelist filter).
 *
 * Proves the SQL filter isolates the queue at the DB level against Supabase.
 *
 * Scenario:
 *   1. Insert J_DEEP with task_type='socratic-deep-evaluation' and queue_name='nglakoni'
 *   2. Call nglakoni_claim(worker).
 *      -> Assert: nglakoni_claim MUST NOT claim J_DEEP. J_DEEP remains status='queued', locked_by=null, attempts=0.
 *   3. Insert J_MQ with task_type='module-question' and queue_name='nglakoni'
 *   4. Call nglakoni_claim(worker).
 *      -> Assert: nglakoni_claim claims J_MQ (or another whitelisted job), but NEVER J_DEEP.
 *   5. Call hermes_nous_claim(p_worker, p_lock_seconds).
 *      -> Assert: a Hermes-side consumer claims J_DEEP. If the live Python
 *         bridge already won the race and took J_DEEP, that is an equivalent
 *         pass ("bridge supply intact"). A FAIL here means either the inline
 *         worker stole J_DEEP (036 regression) or nothing can consume it.
 *   6. Clean up test jobs.
 *
 * Run:
 *   node scripts/test-nglakoni-claim-filter.mjs
 */

import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';

function loadEnv(path) {
  const out = {};
  if (!fs.existsSync(path)) return out;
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

if (typeof globalThis.WebSocket === 'undefined') {
  globalThis.WebSocket = class WebSocketStub {
    constructor() {
      throw new Error('WebSocketStub: realtime is unused by this test');
    }
  };
}

const supabase = createClient(URL, KEY);

const J_MQ = '11111111-0000-4000-8000-000000000001';
const J_DEEP = '22222222-0000-4000-8000-000000000002';
const WORKER_INLINE = 'test-inline-probe';
const WORKER_HERMES = 'test-hermes-probe';

let failures = 0;
const check = (ok, msg) => {
  console.log((ok ? 'PASS ' : 'FAIL ') + msg);
  if (!ok) failures += 1;
};

async function jobState(id) {
  const { data, error } = await supabase
    .from('jobs')
    .select('id, task_type, status, locked_by, attempts')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error('read jobs failed: ' + error.message);
  return data;
}

async function main() {
  console.log('=== Test nglakoni_claim Task Filter (Migration 036) ===\n');

  // 1. Cleanup old test jobs if any
  await supabase.from('jobs').delete().in('id', [J_MQ, J_DEEP]);

  const claimableAt = new Date(Date.now() - 60_000).toISOString();

  // 2. Insert J_DEEP (socratic-deep-evaluation)
  const { error: insDeepErr } = await supabase.from('jobs').insert({
    id: J_DEEP,
    queue_name: 'nglakoni',
    task_type: 'socratic-deep-evaluation',
    payload: { test: 'deep_eval_isolation' },
    status: 'queued',
    run_at: claimableAt,
    attempts: 0,
    max_attempts: 3,
  });
  if (insDeepErr) throw new Error('insert J_DEEP failed: ' + insDeepErr.message);

  console.log('1. Inserted J_DEEP (socratic-deep-evaluation) into queue "nglakoni"');

  // 3. Call nglakoni_claim -> must NOT claim J_DEEP
  console.log('2. Calling nglakoni_claim — must IGNORE J_DEEP:');
  const { data: claimedDeep, error: claimDeepErr } = await supabase.rpc('nglakoni_claim', {
    p_worker: WORKER_INLINE,
  });
  if (claimDeepErr) throw new Error('nglakoni_claim failed: ' + claimDeepErr.message);

  const claimedDeepIds = (claimedDeep ?? []).map((j) => j.id);
  const stateDeep = await jobState(J_DEEP);

  check(
    !claimedDeepIds.includes(J_DEEP),
    'nglakoni_claim did NOT return J_DEEP (task_type filter prevented claim)'
  );
  check(
    stateDeep.status === 'queued' && stateDeep.locked_by === null && stateDeep.attempts === 0,
    'J_DEEP remains status="queued", locked_by=null, attempts=0 (not burned)'
  );

  // 4. Insert J_MQ (module-question, whitelisted)
  console.log('\n3. Inserting J_MQ (module-question) into queue "nglakoni"');
  const { error: insMqErr } = await supabase.from('jobs').insert({
    id: J_MQ,
    queue_name: 'nglakoni',
    task_type: 'module-question',
    payload: { test: 'module_question_valid' },
    status: 'queued',
    run_at: new Date(Date.now() - 120_000).toISOString(), // earlier run_at
    attempts: 0,
    max_attempts: 3,
  });
  if (insMqErr) throw new Error('insert J_MQ failed: ' + insMqErr.message);

  // 5. Call nglakoni_claim -> should claim J_MQ
  console.log('4. Calling nglakoni_claim — whitelisted job can be claimed:');
  const { data: claimedMq, error: claimMqErr } = await supabase.rpc('nglakoni_claim', {
    p_worker: WORKER_INLINE,
  });
  if (claimMqErr) throw new Error('nglakoni_claim failed: ' + claimMqErr.message);

  const claimedMqIds = (claimedMq ?? []).map((j) => j.id);
  const stateMq = await jobState(J_MQ);
  const stateDeepAfter = await jobState(J_DEEP);

  check(
    claimedMqIds.includes(J_MQ) && stateMq.locked_by === WORKER_INLINE,
    'J_MQ was successfully claimed by inline worker'
  );
  check(
    stateDeepAfter.locked_by !== WORKER_INLINE,
    'J_DEEP never claimed by inline worker while whitelisted job was claimed'
  );

  // 6. Test hermes_nous_claim -> bridge CAN claim J_DEEP.
  //    Bridge-tolerant: a live Python bridge polling this queue will often win
  //    the race and claim J_DEEP before this probe does. That itself proves
  //    bridge supply is intact, so treat it as a pass-with-note. We only invoke
  //    the RPC ourselves when the job is still waiting for a consumer.
  console.log('\n5. Verifying bridge can claim J_DEEP:');
  const stateBeforeBridge = await jobState(J_DEEP);
  const bridgeAlreadyClaimed =
    stateBeforeBridge.status !== 'queued' && stateBeforeBridge.locked_by !== WORKER_INLINE;

  if (bridgeAlreadyClaimed) {
    check(
      true,
      `live bridge already claimed J_DEEP (status=${stateBeforeBridge.status}, locked_by=${stateBeforeBridge.locked_by}) — bridge supply intact`
    );
  } else {
    const { data: hermesClaimed, error: hermesErr } = await supabase.rpc('hermes_nous_claim', {
      p_worker: WORKER_HERMES,
      p_lock_seconds: 60,
    });
    if (hermesErr) throw new Error('hermes_nous_claim failed: ' + hermesErr.message);

    const hermesIds = (hermesClaimed ?? []).map((j) => j.id);
    const stateDeepHermes = await jobState(J_DEEP);

    if (hermesIds.includes(J_DEEP) && stateDeepHermes.locked_by === WORKER_HERMES) {
      check(true, 'hermes_nous_claim successfully claimed J_DEEP for Hermes bridge');
    } else {
      // Lost the race to the live bridge between the read above and this RPC.
      // Still a Hermes-side consumer — never the inline Next.js worker.
      check(
        stateDeepHermes.locked_by !== WORKER_INLINE && stateDeepHermes.status !== 'queued',
        `live bridge won the race for J_DEEP (status=${stateDeepHermes.status}, locked_by=${stateDeepHermes.locked_by}) — bridge supply intact`
      );
    }
  }

  // 7. Cleanup
  console.log('\n6. Cleanup test jobs');
  await supabase.from('jobs').delete().in('id', [J_MQ, J_DEEP]);

  if (failures > 0) {
    console.error('\nRESULT: ' + failures + ' CHECK(S) FAILED');
    process.exit(1);
  }
  console.log('\nRESULT: ALL CHECKS PASSED');
}

main().catch((err) => {
  console.error('FAIL unexpected: ' + err.message);
  process.exit(2);
});

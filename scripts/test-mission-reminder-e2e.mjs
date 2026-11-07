/**
 * End-to-end test for the mission_reminder durable-job path (plan L9).
 *
 * Exercises the REAL runtime wiring, not mocks:
 *   /api/cron/jobs (Bearer CRON_SECRET)
 *     -> runJobBatch
 *     -> claimJobsForOwnedTasks (now includes 'mission_reminder')
 *     -> processMissionReminder
 *     -> circadian hold  -> JobRetry(900) -> failOrRetryJob(delay=900)
 *     -> circadian active -> idempotent outbox insert
 *
 * Scenario A: future run_at  -> job NOT claimed before its due time.
 * Scenario B: due now + DND  -> status 'retry', run_at advances ~900s.
 * Scenario C: due now + active -> outbox_events row inserted, job completed.
 *
 * Scoped: fixed test IDs + a dedicated queue namespace only; every row it
 * creates is deleted at the end. Never uses a NULL/empty task_type filter on
 * a live DB.
 *
 * Run: node scripts/test-mission-reminder-e2e.mjs
 * Requires: pnpm dev running on localhost:3000.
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
    const dq = String.fromCharCode(34);
    const sq = String.fromCharCode(39);
    const first = v.charAt(0);
    const last = v.charAt(v.length - 1);
    if (
      v.length > 1 &&
      ((first === dq && last === dq) || (first === sq && last === sq))
    ) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

const env = loadEnv('.env.local');
globalThis.WebSocket = class DummyWebSocket {};
const BASE = process.env.E2E_BASE_URL || 'http://localhost:3000';
const CRON_SECRET = env.CRON_SECRET || 'dev-secret';
const supabase = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: { persistSession: false, autoRefreshToken: false },
  }
);

// ---- fixed test ids (throwaway namespace) -----------------------------------
const Q = 'test-e2e-mission-reminder';
const L_A = 'e2e00000-0000-4000-8000-00000000000a'; // circadian ACTIVE
const L_B = 'e2e00000-0000-4000-8000-00000000000b'; // in DND window
const M_A = 'e2e11111-0000-4000-8000-00000000000a';
const M_B = 'e2e11111-0000-4000-8000-00000000000b';
const J_A = 'e2e22222-0000-4000-8000-00000000000a';
const J_B = 'e2e22222-0000-4000-8000-00000000000b';

let failures = 0;
const check = (ok, msg) => {
  console.log((ok ? 'PASS ' : 'FAIL ') + msg);
  if (!ok) failures += 1;
};

async function tickCron() {
  const res = await fetch(`${BASE}/api/cron/jobs`, {
    headers: { Authorization: `Bearer ${CRON_SECRET}` },
  });
  if (!res.ok)
    throw new Error(`cron/jobs HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

async function jobState(id) {
  const { data, error } = await supabase
    .from('jobs')
    .select('id, status, attempts, run_at')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error('read jobs: ' + error.message);
  return data;
}

async function cleanup() {
  await supabase.from('jobs').delete().in('id', [J_A, J_B]);
  await supabase.from('outbox_events').delete().in('aggregate_id', [M_A, M_B]);
  await supabase
    .from('mission_deliveries')
    .delete()
    .in('mission_id', [M_A, M_B]);
  await supabase.from('missions').delete().in('id', [M_A, M_B]);
  await supabase.from('learners').delete().in('id', [L_A, L_B]);
}

async function main() {
  await cleanup();

  // Two temp learners with opposite circadian windows (UTC, no tz ambiguity).
  const { error: lErr } = await supabase.from('learners').insert([
    {
      id: L_A,
      display_name: 'E2E Active Learner',
      locale: 'id',
      timezone: 'UTC',
      dnd_start_time: '22:00:00',
      active_start_time: '07:00:00',
      scheduler_mode: 'hybrid',
    },
    {
      id: L_B,
      display_name: 'E2E DND Learner',
      locale: 'id',
      timezone: 'UTC',
      // window covers "now" so evaluateCircadianSchedule returns quiet_hours
      dnd_start_time: '00:00:00',
      active_start_time: '23:59:00',
      scheduler_mode: 'hybrid',
    },
  ]);
  if (lErr) throw new Error('insert learners: ' + lErr.message);

  const { error: mErr } = await supabase.from('missions').insert([
    {
      id: M_A,
      learner_id: L_A,
      mission_type: 'circadian_recalibration',
      title: 'E2E A',
      status: 'queued',
    },
    {
      id: M_B,
      learner_id: L_B,
      mission_type: 'circadian_recalibration',
      title: 'E2E B',
      status: 'queued',
    },
  ]);
  if (mErr) throw new Error('insert missions: ' + mErr.message);

  const { error: dErr } = await supabase.from('mission_deliveries').insert([
    { mission_id: M_A, channel: 'whatsapp', status: 'pending' },
    { mission_id: M_B, channel: 'whatsapp', status: 'pending' },
  ]);
  if (dErr) throw new Error('insert deliveries: ' + dErr.message);

  // 60s slack on run_at: the client clock runs ~1.1s ahead of the DB server.
  const dueSoon = new Date(Date.now() + 75_000).toISOString();
  const dueNow = new Date(Date.now() - 60_000).toISOString();

  const { error: jErr } = await supabase.from('jobs').insert([
    {
      id: J_A,
      queue_name: Q,
      task_type: 'mission_reminder',
      status: 'queued',
      payload: { missionId: M_A, to: '628000000000', text: 'E2E reminder A' },
      run_at: dueSoon,
      max_attempts: 48,
      attempts: 0,
      idempotency_key: 'e2e-mr-A',
    },
    {
      id: J_B,
      queue_name: Q,
      task_type: 'mission_reminder',
      status: 'queued',
      payload: { missionId: M_B, to: '628000000000', text: 'E2E reminder B' },
      run_at: dueNow,
      max_attempts: 48,
      attempts: 0,
      idempotency_key: 'e2e-mr-B',
    },
  ]);
  if (jErr) throw new Error('insert jobs: ' + jErr.message);
  console.log(
    'setup done: 2 learners, 2 missions, 2 jobs (A due in 75s, B due now + DND)\n'
  );

  // ---- Scenario A: future run_at must NOT be claimed ------------------------
  await tickCron();
  const aEarly = await jobState(J_A);
  check(
    aEarly.status === 'queued' && aEarly.attempts === 0,
    'A: future job untouched before due time'
  );

  // ---- Scenario B: due now but DND -> retry with 900s delay -----------------
  const bAfter = await jobState(J_B);
  console.log(
    '   B after first tick: status=' +
      bAfter.status +
      ' attempts=' +
      bAfter.attempts +
      ' run_at=' +
      bAfter.run_at
  );
  check(
    bAfter.status === 'retry' && bAfter.attempts === 1,
    'B: DND hold produced status=retry, attempts=1'
  );
  const bDelayMs = new Date(bAfter.run_at).getTime() - Date.now();
  check(
    bDelayMs > 800_000 && bDelayMs < 1_000_000,
    'B: retry delay ~900s (got ' + Math.round(bDelayMs / 1000) + 's)'
  );

  const { data: bOutbox } = await supabase
    .from('outbox_events')
    .select('id')
    .eq('aggregate_id', M_B)
    .maybeSingle();
  check(!bOutbox, 'B: no outbox event while held');

  // ---- Scenario C: wait for A to become due, then outbox insert -------------
  console.log('\nwaiting ~80s for job A to reach its run_at...');
  await new Promise((r) => setTimeout(r, 82_000));
  await tickCron();

  const aFinal = await jobState(J_A);
  console.log(
    '   A after due: status=' + aFinal.status + ' attempts=' + aFinal.attempts
  );
  check(aFinal.status === 'completed', 'A: job completed after run_at reached');

  const aOutboxRes = await supabase
    .from('outbox_events')
    .select('id, event_type, status, aggregate_id')
    .eq('aggregate_id', M_A)
    .order('created_at', { ascending: false })
    .limit(10);
  const aOutbox = (aOutboxRes.data || []).find(
    (e) => e.event_type === 'mission_reminder'
  );
  if (aOutboxRes.error)
    console.log('   outbox query error: ' + aOutboxRes.error.message);
  console.log('   rows for M_A: ' + JSON.stringify(aOutboxRes.data));
  // 'pending' = inserted, waiting for the outbox worker.
  // 'published' = the outbox worker already picked it up and delivered it —
  // even better, it proves the whole chain through the Meta API. Either is a
  // pass; what would fail is no row at all.
  check(
    !!aOutbox,
    'A: outbox event inserted (status=' + (aOutbox?.status || 'MISSING') + ')'
  );
  check(
    aOutbox?.status === 'pending' || aOutbox?.status === 'published',
    'A: outbox status is pending or published'
  );

  // ---- cleanup --------------------------------------------------------------
  await cleanup();
  console.log('\ncleanup done');
  if (failures > 0) {
    console.error('RESULT: ' + failures + ' CHECK(S) FAILED');
    process.exit(1);
  }
  console.log('RESULT: ALL CHECKS PASSED');
}

main().catch((e) => {
  console.error('FAIL unexpected: ' + e.message);
  cleanup().finally(() => process.exit(1));
});

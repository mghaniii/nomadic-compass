/**
 * Discriminative live-DB test for Fase 1: WA completion -> deep evaluation parity.
 *
 * Proves the WhatsApp completion turn no longer unlocks Module 02 inline, that
 * the unlock authority now lives solely in socratic_finish_evaluation (the
 * bridge finalizer), and that the WA post-unlock notification is written to the
 * transactional outbox.
 *
 * Scenario:
 *   A. Positive path (topic A):
 *      1. Throwaway learner + topic (module 01 active, module 02 locked).
 *      2. socratic_record_turn_learner(p_enqueue_deep=true) — the WA webhook
 *         completion turn.
 *         -> Assert: status='evaluating', a socratic-deep-evaluation job is
 *            enqueued, dialogue_version incremented, and topics.ai_modules is
 *            UNCHANGED (module 02 still locked) — the inline unlock is gone.
 *      3. Simulate the bridge claiming + finalizing with a passing Hermes result.
 *         -> Assert: module 01 'completed', module 02 'active' (unlock happens
 *            ONLY here), and an outbox_events row for the WA notification.
 *   B. Negative path (topic B):
 *      4. Same submit, but the Hermes result scores below the 0.70 gate.
 *         -> Assert: status back to 'awaiting_answer', module 02 stays locked,
 *            no outbox row.
 *
 * Run:
 *   node scripts/test-fase1-wa-deep-eval-parity.mjs
 *
 * NOTE: uses a fixed sentinel namespace and deletes only those exact rows.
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
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

const env = loadEnv('.env.local');
const URL = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;

if (!URL || !KEY) {
  console.error('FAIL env: NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing in .env.local');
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

// Throwaway namespace: fixed sentinel UUIDs only (distinct from the Fase 3 test).
const LEARNER_ID = 'aaaaaaaa-0000-4000-8000-000000000001';
const TOPIC_A_ID = 'aaaaaaaa-0000-4000-8000-000000000002';
const TOPIC_B_ID = 'aaaaaaaa-0000-4000-8000-000000000003';
const ATTEMPT_A_ID = 'aaaaaaaa-0000-4000-8000-000000000004';
const ATTEMPT_B_ID = 'aaaaaaaa-0000-4000-8000-000000000005';
const WA_IDENTITY_HASH = 'fase1-parity-probe-hash';
const PROBE_WORKER = 'test-fase1-parity-probe';

const aiModules = (mod01Status, mod02Status) => [
  { id: 'mod-01-f1', moduleNumber: '01', title: 'Pemahaman Inti', description: 'Fase 1 fixture A', status: mod01Status, statusLabel: 'Evaluasi Pemahaman' },
  { id: 'mod-02-f1', moduleNumber: '02', title: 'Praktik Nyata', description: 'Fase 1 fixture A', status: mod02Status, statusLabel: mod02Status === 'locked' ? 'Terkunci' : 'Siap Praktik' },
];

let failures = 0;
const check = (ok, msg) => {
  console.log((ok ? 'PASS ' : 'FAIL ') + msg);
  if (!ok) failures += 1;
};

async function cleanup() {
  // Order respects FKs: outbox/jobs -> evaluations -> topics -> identity -> learner.
  await supabase.from('outbox_events').delete().in('aggregate_id', [ATTEMPT_A_ID, ATTEMPT_B_ID]);
  await supabase.from('jobs').delete().in('payload->>attemptId', [ATTEMPT_A_ID, ATTEMPT_B_ID]);
  await supabase.from('module_evaluations').delete().in('id', [ATTEMPT_A_ID, ATTEMPT_B_ID]);
  await supabase.from('topics').delete().in('id', [TOPIC_A_ID, TOPIC_B_ID]);
  await supabase.from('whatsapp_identities').delete().eq('wa_id_hash', WA_IDENTITY_HASH);
  await supabase.from('learners').delete().eq('id', LEARNER_ID);
}

function moduleStatuses(aiModules, moduleNumber) {
  if (!Array.isArray(aiModules)) return null;
  const m = aiModules.find((x) => x.moduleNumber === moduleNumber);
  return m?.status ?? null;
}

async function topicAiModules(topicId) {
  const { data, error } = await supabase
    .from('topics')
    .select('ai_modules')
    .eq('id', topicId)
    .maybeSingle();
  if (error) throw new Error('read topics failed: ' + error.message);
  return data?.ai_modules ?? null;
}

async function insertFixture(topicId, attemptId, question) {
  const { error: tErr } = await supabase.from('topics').insert({
    id: topicId,
    learner_id: LEARNER_ID,
    title: 'Fase 1 Parity Topic ' + topicId.slice(-1).toUpperCase(),
    description: 'throwaway fixture',
    desired_outcome: 'throwaway outcome',
    ai_modules: aiModules('active', 'locked'),
    status: 'active',
  });
  if (tErr) throw new Error('insert topic failed: ' + tErr.message);

  // The hash must be computed from the row as the RPC's guard sees it, so read
  // the inserted topic back rather than reconstructing it in JS.
  const { data: inserted, error: readErr } = await supabase
    .from('topics')
    .select('title, desired_outcome, ai_modules')
    .eq('id', topicId)
    .maybeSingle();
  if (readErr) throw new Error('read back topic failed: ' + readErr.message);

  const contentHash = await computeHashFor(inserted);
  const { error: aErr } = await supabase.from('module_evaluations').insert({
    id: attemptId,
    learner_id: LEARNER_ID,
    topic_id: topicId,
    module_id: 'mod-01-f1',
    content_hash: contentHash,
    status: 'awaiting_answer',
    question,
  });
  if (aErr) throw new Error('insert attempt failed: ' + aErr.message);
}

// The hash the content guard computes — must match or the RPC will not find the
// attempt row (it silently inserts its own instead, which would defeat the test).
async function computeHashFor(topicRow) {
  const { data: hash, error: hashErr } = await supabase.rpc('nglakoni_module_hash', {
    p_topic: {
      ai_modules: topicRow?.ai_modules ?? [],
      title: topicRow?.title ?? '',
      desired_outcome: topicRow?.desired_outcome ?? '',
    },
  });
  if (hashErr) throw new Error('nglakoni_module_hash failed: ' + hashErr.message);
  return hash;
}

async function submitWaCompletion(topicId, attemptId, answer) {
  // Mirrors the WA webhook completion turn: real learner id, enqueue deep eval.
  const { data, error } = await supabase.rpc('socratic_record_turn_learner', {
    p_learner: LEARNER_ID,
    p_topic_id: topicId,
    p_expected_version: 0,
    p_message: answer,
    p_persona: 'sokratis',
    p_dialogue_history: [
      { role: 'hermes', text: 'Jelaskan konsep inti topik ini.' },
      { role: 'learner', text: answer },
    ],
    p_quick_result: {
      completionCandidate: true,
      question: 'Jelaskan konsep inti topik ini.',
      feedback: 'fast-path pre-check',
      score: 0.85,
      covered_subtopics: ['Area 1', 'Area 2'],
      critical_misconception: false,
    },
    p_enqueue_deep: true,
    p_source: 'whatsapp_socratic_flow',
  });
  if (error) throw new Error('socratic_record_turn_learner failed: ' + error.message);
  return data;
}

// Pretend the bridge claimed the job (status/lock/attempts exactly as the
// finalizer's guard requires) and finalize a Hermes result.
async function bridgeFinalize(jobId, attemptId, dialogueVersion, result) {
  const { error: claimErr } = await supabase
    .from('jobs')
    .update({
      status: 'processing',
      locked_by: PROBE_WORKER,
      lock_until: new Date(Date.now() + 120_000).toISOString(),
      attempts: 1,
    })
    .eq('id', jobId);
  if (claimErr) throw new Error('claim job failed: ' + claimErr.message);

  const { data, error } = await supabase.rpc('socratic_finish_evaluation', {
    p_job: jobId,
    p_worker: PROBE_WORKER,
    p_lease: 1,
    p_result: result,
    p_retry: false,
  });
  if (error) throw new Error('socratic_finish_evaluation failed: ' + error.message);
  return data;
}

async function readAttempt(attemptId) {
  const { data, error } = await supabase
    .from('module_evaluations')
    .select('status, dialogue_version, deep_evaluation_status, deep_result')
    .eq('id', attemptId)
    .maybeSingle();
  if (error) throw new Error('read attempt failed: ' + error.message);
  return data;
}

async function findDeepJob(attemptId) {
  const { data, error } = await supabase
    .from('jobs')
    .select('id, task_type, status, payload')
    .eq('payload->>attemptId', attemptId)
    .order('created_at', { ascending: false })
    .limit(5);
  if (error) throw new Error('read jobs failed: ' + error.message);
  return (data ?? []).find((j) => j.task_type === 'socratic-deep-evaluation');
}

async function main() {
  console.log('=== Test Fase 1: WA completion -> Deep Evaluation parity ===\n');
  await cleanup();

  const { error: learnerErr } = await supabase.from('learners').insert({
    id: LEARNER_ID,
    display_name: 'Fase 1 Parity Learner',
  });
  if (learnerErr) throw new Error('insert learner failed: ' + learnerErr.message);

  // WA identity so the post-unlock outbox notification has a phone to send to.
  const { error: identErr } = await supabase.from('whatsapp_identities').insert({
    learner_id: LEARNER_ID,
    wa_id_hash: WA_IDENTITY_HASH,
    phone_number: '62800000000001',
  });
  if (identErr) throw new Error('insert whatsapp_identity failed: ' + identErr.message);
  console.log('0. Inserted throwaway learner + whatsapp identity\n');

  // --------------------------------------------------------------------------
  // A. Positive path: WA completion must NOT unlock; only the bridge finalizer may.
  // --------------------------------------------------------------------------
  await insertFixture(TOPIC_A_ID, ATTEMPT_A_ID, 'Jelaskan konsep inti topik A.');
  const aiModulesBefore = await topicAiModules(TOPIC_A_ID);
  console.log('A1. Inserted topic A (module 01 active / module 02 locked)');

  const submitted = await submitWaCompletion(
    TOPIC_A_ID,
    ATTEMPT_A_ID,
    'Konsep intinya adalah pemetaan teruji antara teori dan praktik empiris.'
  );
  console.log('A2. WA completion turn recorded via socratic_record_turn_learner');

  check(submitted?.evaluationStatus === 'queued', `evaluationStatus='queued' (got ${submitted?.evaluationStatus})`);
  check(!!submitted?.jobId, 'a deep-evaluation job id was returned');

  const attemptA = await readAttempt(ATTEMPT_A_ID);
  check(attemptA.status === 'evaluating', `module_evaluations.status='evaluating' (got ${attemptA.status})`);
  check(attemptA.dialogue_version === 1, `dialogue_version incremented 0->1 (got ${attemptA.dialogue_version}) — Blocker 1 fixed`);
  check(attemptA.deep_evaluation_status === 'queued', `deep_evaluation_status='queued' (got ${attemptA.deep_evaluation_status})`);

  // THE key parity assertion: the webhook completion did not touch ai_modules.
  const aiModulesAfterSubmit = await topicAiModules(TOPIC_A_ID);
  check(
    JSON.stringify(aiModulesBefore) === JSON.stringify(aiModulesAfterSubmit),
    'WA completion did NOT write topics.ai_modules (module 02 still locked) — inline unlock removed'
  );
  check(
    moduleStatuses(aiModulesAfterSubmit, '02') === 'locked',
    'module 02 status is still "locked" after the WA completion turn'
  );

  const deepJobA = await findDeepJob(ATTEMPT_A_ID);
  check(deepJobA !== undefined, 'a socratic-deep-evaluation job was enqueued for the WA turn');
  check(
    deepJobA?.payload?.dialogueVersion === attemptA.dialogue_version,
    `job dialogueVersion matches the stored dialogue_version (${attemptA.dialogue_version})`
  );
  // The live scheduler/bridge polls aggressively and may already have CLAIMED the
  // queued job (status='processing') by the time we read it — that is the system
  // working as designed, not a defect. What matters is that a real, claimable
  // deep-eval job exists with the right contract (task_type + dialogueVersion).
  // The finalize below overwrites the claim to PROBE_WORKER; the real bridge only
  // finalizes after a 30-100s Hermes run, so it cannot win the race here, and its
  // later finalize is a no-op once the job is 'completed'.
  check(
    ['queued', 'processing', 'retry'].includes(deepJobA?.status),
    `deep-eval job is a live, claimable job (status=${deepJobA?.status}; the live scheduler may have claimed it already)`
  );

  // Bridge finalizes with a passing Hermes result — unlock authority lives here.
  console.log('\nA3. Simulating bridge finalize with a passing Hermes result:');
  await bridgeFinalize(deepJobA.id, ATTEMPT_A_ID, attemptA.dialogue_version, {
    status: 'completed',
    score: 0.92,
    confidence: 0.9,
    critical_misconception: false,
    feedback: 'Pemahaman mendalam dan terstruktur.',
  });

  const attemptAPassed = await readAttempt(ATTEMPT_A_ID);
  const aiModulesPassed = await topicAiModules(TOPIC_A_ID);
  check(attemptAPassed.status === 'passed', `module_evaluations.status='passed' (got ${attemptAPassed.status})`);
  check(
    moduleStatuses(aiModulesPassed, '01') === 'completed',
    'module 01 flipped to "completed" by the finalizer'
  );
  check(
    moduleStatuses(aiModulesPassed, '02') === 'active',
    'module 02 flipped to "active" — unlock happens only in socratic_finish_evaluation'
  );

  // The 1.4 outbox notification for the WA follow-up message.
  const { data: outboxA, error: outboxErrA } = await supabase
    .from('outbox_events')
    .select('event_type, destination, payload, status')
    .eq('aggregate_id', ATTEMPT_A_ID)
    .maybeSingle();
  if (outboxErrA) throw new Error('read outbox failed: ' + outboxErrA.message);
  check(outboxA?.event_type === 'socratic_module_unlocked', 'outbox event_type="socratic_module_unlocked" written');
  check(outboxA?.destination === 'whatsapp', 'outbox destination="whatsapp"');
  check(
    outboxA?.payload?.to === '62800000000001',
    'outbox payload resolved the learner phone from whatsapp_identities'
  );
  check(
    typeof outboxA?.payload?.text === 'string' && outboxA.payload.text.length > 0,
    'outbox payload carries the WA notification text'
  );

  // --------------------------------------------------------------------------
  // B. Negative path: a below-gate Hermes result must not unlock.
  // --------------------------------------------------------------------------
  console.log('\nB1. Inserted topic B (module 01 active / module 02 locked)');
  await insertFixture(TOPIC_B_ID, ATTEMPT_B_ID, 'Jelaskan konsep inti topik B.');
  const aiModulesBBefore = await topicAiModules(TOPIC_B_ID);

  const submittedB = await submitWaCompletion(
    TOPIC_B_ID,
    ATTEMPT_B_ID,
    'Jawaban dangkal yang tidak memenuhi ambang batas evaluasi mendalam.'
  );
  check(submittedB?.evaluationStatus === 'queued', 'topic B: deep-eval job enqueued too');

  const deepJobB = await findDeepJob(ATTEMPT_B_ID);
  check(deepJobB !== undefined, 'topic B: socratic-deep-evaluation job exists');

  console.log('B2. Bridge finalize with score below the 0.70 gate:');
  await bridgeFinalize(deepJobB.id, ATTEMPT_B_ID, (await readAttempt(ATTEMPT_B_ID)).dialogue_version, {
    status: 'completed',
    score: 0.55,
    confidence: 0.6,
    critical_misconception: false,
    feedback: 'Belum memenuhi ambang batas.',
  });

  const attemptB = await readAttempt(ATTEMPT_B_ID);
  const aiModulesBAfter = await topicAiModules(TOPIC_B_ID);
  check(
    attemptB.status === 'awaiting_answer',
    `below-gate result set status back to 'awaiting_answer' (got ${attemptB.status})`
  );
  check(
    JSON.stringify(aiModulesBBefore) === JSON.stringify(aiModulesBAfter),
    'below-gate result did NOT unlock module 02 (still locked)'
  );

  const { data: outboxB } = await supabase
    .from('outbox_events')
    .select('id')
    .eq('aggregate_id', ATTEMPT_B_ID)
    .maybeSingle();
  check(!outboxB, 'no outbox notification written for a below-gate result');

  // --------------------------------------------------------------------------
  console.log('\nCleanup throwaway rows');
  await cleanup();

  if (failures > 0) {
    console.error('\nRESULT: ' + failures + ' CHECK(S) FAILED');
    process.exit(1);
  }
  console.log('\nRESULT: ALL CHECKS PASSED');
}

main().catch(async (err) => {
  console.error('FAIL unexpected: ' + err.message);
  await cleanup().catch(() => {});
  process.exit(2);
});

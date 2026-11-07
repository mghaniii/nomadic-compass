/**
 * Discriminative test for Fase 3 (migration 037) against live Supabase.
 *
 * Proves the web module-evaluation path now routes through deep evaluation
 * instead of the fast-path inline unlock, and that nglakoni_finish can no
 * longer pass Module 01.
 *
 * Scenario:
 *   1. Insert a throwaway topic with ai_modules (module 01 + 02).
 *   2. Insert a module_evaluations row in 'awaiting_answer' with a question.
 *   3. Call socratic_submit_module_answer (worker enabled).
 *      -> Assert: evaluation flips to 'evaluating', a socratic-deep-evaluation
 *         job is enqueued (NOT module-answer), and modulePassed is false.
 *   4. Call nglakoni_finish directly with a fake 'passed' result on a claimed
 *      module-answer job (simulating a legacy inline evaluation).
 *      -> Assert: it does NOT set module_evaluations.status='passed' and does
 *         NOT write ai_modules (both authorities stripped in 037).
 *   5. Call socratic_submit_module_answer with worker disabled.
 *      -> Assert: answer persisted, deep_evaluation_status='disabled', no job.
 *   6. Cleanup all throwaway rows.
 *
 * Run:
 *   node scripts/test-fase3-deep-eval-flow.mjs
 *
 * NOTE: uses fixed sentinel UUIDs and deletes only those exact ids at the end.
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

// Throwaway namespace: fixed sentinel UUIDs only.
const TOPIC_ID = '44444444-0000-4000-8000-000000000004';
const LEARNER_ID = '55555555-0000-4000-8000-000000000005';
const ATTEMPT_ID = '66666666-0000-4000-8000-000000000006';
const ATTEMPT2_ID = '77777777-0000-4000-8000-000000000007';
const LEGACY_JOB_ID = '88888888-0000-4000-8000-000000000008';

// Topic fields used both for the fixture insert and to compute the content
// hash — kept as constants so the hash RPC can never drift from the insert.
const TOPIC_TITLE = 'Fase 3 Fixture Topic';
const TOPIC_OUTCOME = 'throwaway outcome';

const AI_MODULES = [
  {
    id: 'mod-01-test',
    moduleNumber: '01',
    title: 'Pemahaman Inti',
    description: 'Modul 01 fixture',
    status: 'active',
    statusLabel: 'Evaluasi Pemahaman',
  },
  {
    id: 'mod-02-test',
    moduleNumber: '02',
    title: 'Praktik Nyata',
    description: 'Modul 02 fixture',
    status: 'locked',
    statusLabel: 'Terkunci',
  },
];

let failures = 0;
const check = (ok, msg) => {
  console.log((ok ? 'PASS ' : 'FAIL ') + msg);
  if (!ok) failures += 1;
};

async function cleanup() {
  await supabase.from('jobs').delete().in('id', [LEGACY_JOB_ID]);
  await supabase.from('module_evaluations').delete().in('id', [ATTEMPT_ID, ATTEMPT2_ID]);
  await supabase.from('topics').delete().eq('id', TOPIC_ID);
  await supabase.from('learners').delete().eq('id', LEARNER_ID);
}

async function topicAiModules() {
  const { data, error } = await supabase
    .from('topics')
    .select('ai_modules')
    .eq('id', TOPIC_ID)
    .maybeSingle();
  if (error) throw new Error('read topics failed: ' + error.message);
  return data?.ai_modules ?? null;
}

async function main() {
  console.log('=== Test Fase 3: module-answer → Deep Evaluation (Migration 037) ===\n');

  await cleanup();

  // 0. Throwaway learner row (topics.learner_id has an FK to learners).
  const { error: learnerErr } = await supabase.from('learners').insert({
    id: LEARNER_ID,
    display_name: 'Fase 3 Fixture Learner',
  });
  if (learnerErr) throw new Error('insert learner failed: ' + learnerErr.message);
  console.log('0. Inserted throwaway learner (FK prerequisite)');

  // 1. Throwaway topic with the two modules.
  const { error: topicErr } = await supabase.from('topics').insert({
    id: TOPIC_ID,
    learner_id: LEARNER_ID,
    title: TOPIC_TITLE,
    description: 'throwaway fixture',
    desired_outcome: TOPIC_OUTCOME,
    ai_modules: AI_MODULES,
    status: 'active',
  });
  if (topicErr) throw new Error('insert topic failed: ' + topicErr.message);
  console.log('1. Inserted throwaway topic + module 01/02 fixture');

  // 1b. Content hash the guard in 037:63 expects. Computed with the DB's own
  // function (md5 over module 01's id/title/description + topic title +
  // desired_outcome) so the fixture survives any change to either side.
  const { data: contentHash, error: hashErr } = await supabase.rpc('nglakoni_module_hash', {
    p_topic: { ai_modules: AI_MODULES, title: TOPIC_TITLE, desired_outcome: TOPIC_OUTCOME },
  });
  if (hashErr) throw new Error('nglakoni_module_hash failed: ' + hashErr.message);

  // 2. Attempt awaiting an answer (module-question already resolved).
  const { error: attemptErr } = await supabase.from('module_evaluations').insert({
    id: ATTEMPT_ID,
    learner_id: LEARNER_ID,
    topic_id: TOPIC_ID,
    module_id: 'mod-01-test',
    content_hash: contentHash,
    status: 'awaiting_answer',
    question: 'Jelaskan konsep inti dari topik ini dengan kata-kata Anda sendiri.',
  });
  if (attemptErr) throw new Error('insert attempt failed: ' + attemptErr.message);
  console.log('2. Inserted module_evaluations (awaiting_answer)\n');

  // 3. Submit answer with worker ENABLED.
  console.log('3. Calling socratic_submit_module_answer (worker enabled):');
  const { data: submitted, error: submitErr } = await supabase.rpc('socratic_submit_module_answer', {
    p_attempt: ATTEMPT_ID,
    p_answer: 'Konsep intinya adalah pemetaan antara teori dan praktik yang teruji secara empiris.',
    p_worker_enabled: true,
  });
  if (submitErr) throw new Error('socratic_submit_module_answer failed: ' + submitErr.message);

  check(submitted?.evaluationStatus === 'queued', `evaluationStatus='queued' (got ${submitted?.evaluationStatus})`);
  check(submitted?.modulePassed === false, 'modulePassed=false from the submit RPC');

  const { data: attemptAfter, error: readErr } = await supabase
    .from('module_evaluations')
    .select('status, dialogue_version, deep_evaluation_status, result')
    .eq('id', ATTEMPT_ID)
    .maybeSingle();
  if (readErr) throw new Error('read attempt failed: ' + readErr.message);

  check(attemptAfter.status === 'evaluating', `module_evaluations.status='evaluating' (got ${attemptAfter.status})`);
  check(
    Array.isArray(attemptAfter.result?.dialogue_history) && attemptAfter.result.dialogue_history.length === 2,
    'result.dialogue_history has the 2-turn hermes/learner contract the bridge requires'
  );
  check(
    attemptAfter.result?.completionCandidate === true,
    'result.completionCandidate=true so socratic_finish_evaluation can pass it'
  );

  // A socratic-deep-evaluation job must exist for this attempt — NOT module-answer.
  const { data: deepJobs, error: jobErr } = await supabase
    .from('jobs')
    .select('id, task_type, status, payload, idempotency_key')
    .eq('payload->>attemptId', ATTEMPT_ID)
    .order('created_at', { ascending: false })
    .limit(5);
  if (jobErr) throw new Error('read jobs failed: ' + jobErr.message);

  const deepJob = deepJobs?.find((j) => j.task_type === 'socratic-deep-evaluation');
  check(deepJob !== undefined, 'a socratic-deep-evaluation job was enqueued for the attempt');
  check(
    !deepJobs?.some((j) => j.task_type === 'module-answer'),
    'NO module-answer job was created (the inline-evaluated path is gone)'
  );
  check(
    deepJob?.payload?.dialogueVersion === attemptAfter.dialogue_version,
    `job payload dialogueVersion matches module_evaluations.dialogue_version (${attemptAfter.dialogue_version})`
  );
  check(deepJob?.status === 'queued', `deep-eval job status='queued' (got ${deepJob?.status})`);

  // 4. Legacy drain: nglakoni_finish must refuse to pass Module 01.
  console.log('\n4. Probing nglakoni_finish cannot pass module 01 anymore:');
  const { error: legacyJobErr } = await supabase.from('jobs').insert({
    id: LEGACY_JOB_ID,
    queue_name: 'nglakoni',
    task_type: 'module-answer',
    payload: { attemptId: ATTEMPT_ID },
    status: 'processing',
    locked_by: 'test-fase3-probe',
    lock_until: new Date(Date.now() + 120_000).toISOString(),
    attempts: 1,
    max_attempts: 3,
  });
  if (legacyJobErr) throw new Error('insert legacy job failed: ' + legacyJobErr.message);

  const aiModulesBefore = await topicAiModules();

  // Simulate the old fast-path "passed" result arriving through nglakoni_finish.
  const { error: finishErr } = await supabase.rpc('nglakoni_finish', {
    p_job: LEGACY_JOB_ID,
    p_worker: 'test-fase3-probe',
    p_lease: 1,
    p_result: {
      status: 'passed',
      score: 0.99,
      confidence: 0.99,
      critical_misconception: false,
      feedback: 'fast-path forgery attempt',
    },
    p_retry: false,
  });
  if (finishErr) throw new Error('nglakoni_finish failed: ' + finishErr.message);

  const { data: attemptAfterFinish } = await supabase
    .from('module_evaluations')
    .select('status')
    .eq('id', ATTEMPT_ID)
    .maybeSingle();
  const aiModulesAfter = await topicAiModules();

  check(
    attemptAfterFinish?.status !== 'passed',
    `nglakoni_finish did NOT set status='passed' (got ${attemptAfterFinish?.status}) — nglakoni_module_passed stays false`
  );
  check(
    JSON.stringify(aiModulesBefore) === JSON.stringify(aiModulesAfter),
    'nglakoni_finish did NOT write topics.ai_modules (module 02 still locked)'
  );

  // 5. Worker-disabled contract.
  console.log('\n5. Worker disabled: answer saved, no unlock, no job:');
  const { error: attempt2Err } = await supabase.from('module_evaluations').insert({
    id: ATTEMPT2_ID,
    learner_id: LEARNER_ID,
    topic_id: TOPIC_ID,
    module_id: 'mod-01-test',
    content_hash: contentHash,
    status: 'awaiting_answer',
    question: 'Pertanyaan fixture kedua?',
  });
  if (attempt2Err) throw new Error('insert attempt2 failed: ' + attempt2Err.message);

  const { data: disabled, error: disabledErr } = await supabase.rpc('socratic_submit_module_answer', {
    p_attempt: ATTEMPT2_ID,
    p_answer: 'Jawaban fixture untuk mode worker disabled.',
    p_worker_enabled: false,
  });
  if (disabledErr) throw new Error('disabled submit failed: ' + disabledErr.message);

  check(disabled?.evaluationStatus === 'disabled', `evaluationStatus='disabled' (got ${disabled?.evaluationStatus})`);
  check(disabled?.jobId === null || disabled?.jobId === undefined, 'no job enqueued when worker disabled');

  const { data: attempt2 } = await supabase
    .from('module_evaluations')
    .select('answer, status, deep_evaluation_status')
    .eq('id', ATTEMPT2_ID)
    .maybeSingle();
  check(!!attempt2?.answer, 'answer persisted even with worker disabled');
  check(
    attempt2?.deep_evaluation_status === 'disabled',
    `deep_evaluation_status='disabled' (got ${attempt2?.deep_evaluation_status})`
  );

  // 6. Cleanup
  console.log('\n6. Cleanup throwaway rows');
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

/**
 * Confirms whether an EXTERNAL scheduler drains the durable JOBS queue on the
 * shared live DB (not the local dev server, and not a local dev-worker).
 *
 * Inserts a due mission_reminder job + active learner + mission and then NEVER
 * touches localhost:3000. If the job gets claimed/processed anyway, an external
 * scheduler is hitting the deployed /api/cron/jobs against this DB — which is
 * the precondition for the whole mission_reminder feature in production.
 *
 * Scoped to fixed test ids + a dedicated queue; self-cleaning.
 * Run: node scripts/probe-external-jobs-scheduler.mjs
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
    if (
      v.length > 1 &&
      ((v.charAt(0) === dq && v.slice(-1) === dq) ||
        (v.charAt(0) === sq && v.slice(-1) === sq))
    ) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

const env = loadEnv('.env.local');
globalThis.WebSocket = class DummyWebSocket {};
const supabase = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: { persistSession: false, autoRefreshToken: false },
  }
);

const Q = 'test-probe-external-scheduler';
const L = 'a0e00000-0000-4000-8000-000000000001';
const M = 'a0e11111-0000-4000-8000-000000000001';
const J = 'a0e22222-0000-4000-8000-000000000001';

await supabase.from('jobs').delete().eq('id', J);
await supabase.from('outbox_events').delete().eq('aggregate_id', M);
await supabase.from('mission_deliveries').delete().eq('mission_id', M);
await supabase.from('missions').delete().eq('id', M);
await supabase.from('learners').delete().eq('id', L);

await supabase.from('learners').insert({
  id: L,
  display_name: 'Probe External',
  locale: 'id',
  timezone: 'UTC',
  dnd_start_time: '22:00:00',
  active_start_time: '07:00:00',
  scheduler_mode: 'hybrid',
});
await supabase.from('missions').insert({
  id: M,
  learner_id: L,
  mission_type: 'circadian_recalibration',
  title: 'Probe External',
  status: 'queued',
});
await supabase
  .from('mission_deliveries')
  .insert({ mission_id: M, channel: 'whatsapp', status: 'pending' });

const { data: job } = await supabase
  .from('jobs')
  .insert({
    id: J,
    queue_name: Q,
    task_type: 'mission_reminder',
    status: 'queued',
    payload: {
      missionId: M,
      to: '628000000000',
      text: 'probe external scheduler',
    },
    run_at: new Date(Date.now() - 60_000).toISOString(),
    max_attempts: 48,
    attempts: 0,
    idempotency_key: 'probe-ext-1',
  })
  .select('id')
  .maybeSingle();

console.log(
  'inserted due job ' +
    (job?.id || '(none)') +
    ' — NOT touching localhost; watching for an external claim...'
);

for (let i = 0; i < 24; i++) {
  await new Promise((r) => setTimeout(r, 5_000));
  const { data } = await supabase
    .from('jobs')
    .select('status, attempts, locked_by, run_at')
    .eq('id', J)
    .maybeSingle();
  const t = new Date().toISOString().slice(11, 19);
  console.log(
    `  [t+${(i + 1) * 5}s] ${t} status=${data?.status} attempts=${data?.attempts} locked_by=${data?.locked_by || '-'}`
  );
  if (data && data.status !== 'queued') {
    const { data: outbox } = await supabase
      .from('outbox_events')
      .select('id, status')
      .eq('aggregate_id', M)
      .maybeSingle();
    console.log(
      '\n=> EXTERNAL SCHEDULER CONFIRMED: job was processed without any local tick.'
    );
    console.log(
      '   final job status=' + data.status + ' attempts=' + data.attempts
    );
    console.log(
      '   outbox event created: ' +
        (outbox ? 'yes (status=' + outbox.status + ')' : 'no')
    );
    await supabase.from('jobs').delete().eq('id', J);
    await supabase.from('outbox_events').delete().eq('aggregate_id', M);
    await supabase.from('mission_deliveries').delete().eq('mission_id', M);
    await supabase.from('missions').delete().eq('id', M);
    await supabase.from('learners').delete().eq('id', L);
    console.log('cleanup done');
    process.exit(0);
  }
}

console.log(
  '\n=> job stayed queued for 120s. No external scheduler is draining /api/cron/jobs against this DB.'
);
await supabase.from('jobs').delete().eq('id', J);
await supabase.from('mission_deliveries').delete().eq('mission_id', M);
await supabase.from('missions').delete().eq('id', M);
await supabase.from('learners').delete().eq('id', L);
console.log('cleanup done');

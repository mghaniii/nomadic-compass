/**
 * Determines WHO is draining the outbox queue on the shared live DB:
 * the local dev-worker (locked_by contains "local") or an external/Vercel
 * scheduler (locked_by contains a real region code like iad1/sfo1).
 *
 * This directly answers the L0 blocker: is a prod scheduler hitting
 * /api/cron/outbox against this database?
 *
 * Scoped to a fixed event_type nothing real uses; self-cleaning.
 * Run: node scripts/probe-who-ticks-outbox.mjs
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

const EVT = 'probe-who-ticks-outbox';
await supabase.from('outbox_events').delete().eq('event_type', EVT);

const { data: ev } = await supabase
  .from('outbox_events')
  .insert({
    event_type: EVT,
    aggregate_type: 'probe',
    destination: 'whatsapp',
    payload: { to: '628000000000', text: 'probe' },
    status: 'pending',
    attempts: 0,
  })
  .select('id')
  .maybeSingle();

console.log('inserted probe outbox event ' + (ev?.id || '(none)'));
console.log('waiting 12s for any outbox worker to pick it up...');
await new Promise((r) => setTimeout(r, 12_000));

const { data: after } = await supabase
  .from('outbox_events')
  .select('id, status, locked_by, attempts, published_at, error_message')
  .eq('id', ev?.id)
  .maybeSingle();

console.log('\nafter 12s: ' + JSON.stringify(after));
if (after) {
  if (after.status === 'pending' && after.attempts === 0) {
    console.log(
      '\n=> NOTHING drained it in 12s. No outbox worker is running against this DB right now.'
    );
  } else {
    const who = after.locked_by || '';
    const isLocal = /local|dev-worker/i.test(who);
    console.log('\n=> drained by: ' + who);
    console.log(
      '   source: ' +
        (isLocal
          ? 'LOCAL dev-worker (pnpm dev:worker) — does NOT prove prod scheduling'
          : 'EXTERNAL scheduler with region code — a real prod cron IS hitting this shared DB')
    );
    if (after.published_at)
      console.log('   published_at: ' + after.published_at);
    if (after.error_message)
      console.log('   error_message: ' + after.error_message);
  }
}

await supabase.from('outbox_events').delete().eq('event_type', EVT);
console.log('cleanup done');

/**
 * scratch/live-verify.mjs — Verifikasi runtime Bagian D (Prioritas 3)
 *
 * Jalankan dari root repo:  node scratch/live-verify.mjs
 *
 * Script ini membaca .env.local DI MESIN ANDA (operator), bukan oleh agent.
 * Memverifikasi 4 lapis health Hermes + probe diskriminatif mission mentor:
 *   Lapis 1 — container/port TCP hidup
 *   Lapis 2 — gateway HTTP /health
 *   Lapis 3 — Atria inference end-to-end (smoke-test run)
 *   Lapis 4 — skill nomadic ter-mount + terdaftar di config.yaml
 *   Probe  — output run mission mengikuti kontrak SKILL.md (mis. "Nglakoni")
 */

import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

// ---------------------------------------------------------------------------
// Muat .env.local (hanya di mesin operator). Tidak menimpa env yang sudah ada.
// ---------------------------------------------------------------------------
const envPath = path.join(root, '.env.local');
if (!fs.existsSync(envPath)) {
  console.error(`✗ File ${envPath} tidak ditemukan. Jalankan dari root repo.`);
  process.exit(1);
}
for (const line of fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
  const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
  if (match && !process.env[match[1]]) {
    process.env[match[1]] = match[2].replace(/^["']|["']$/g, '').trim();
  }
}

const apiUrl = process.env.HERMES_API_URL;
const apiKey = process.env.HERMES_API_KEY;

if (!apiUrl || !apiKey) {
  console.error('✗ HERMES_API_URL / HERMES_API_KEY tidak ada di .env.local');
  process.exit(1);
}

const results = [];
const report = (name, ok, detail) => results.push({ name, ok, detail });

// ---------------------------------------------------------------------------
// Lapis 1 — Docker/container: raw TCP connect
// ---------------------------------------------------------------------------
async function checkDocker() {
  const url = new URL(apiUrl);
  const port = url.port || (url.protocol === 'https:' ? '443' : '80');
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const settle = (ok, detail) => {
      clearTimeout(timer);
      socket.destroy();
      resolve({ ok, detail });
    };
    const timer = setTimeout(() => settle(false, 'timeout 1000ms'), 1000);
    socket.once('connect', () => settle(true, `${url.hostname}:${port}`));
    socket.once('error', (e) => settle(false, e.message));
    socket.connect(Number(port), url.hostname);
  });
}

// ---------------------------------------------------------------------------
// Lapis 2 — Hermes HTTP /health
// ---------------------------------------------------------------------------
async function checkHermes() {
  const res = await fetch(new URL('/health', apiUrl), {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
  const body = await res.json();
  return { ok: body.status === 'ok' || body.status === 'healthy', detail: JSON.stringify(body) };
}

// ---------------------------------------------------------------------------
// Lapis 4 — skills ter-mount + terdaftar
// ---------------------------------------------------------------------------
function checkSkills() {
  const configPath =
    process.env.HERMES_CONFIG_PATH ||
    path.join(root, 'hermes-engine', '.hermes-data', 'config.yaml');
  if (!fs.existsSync(configPath)) {
    return { ok: false, detail: `config.yaml tidak ada: ${configPath}` };
  }
  const config = fs.readFileSync(configPath, 'utf-8');
  const registered = /external_dirs:/.test(config) && /\/opt\/nomadic\/skills/.test(config);

  const skillsPath = process.env.HERMES_SKILLS_PATH || path.join(root, 'hermes-engine', 'skills');
  const skills = ['nomadic_mission_mentor', 'nomadic_socratic', 'nomadic_project_evaluator', 'nomadic_knowledge_vault'];
  const present = skills.filter((s) => fs.existsSync(path.join(skillsPath, s, 'SKILL.md')));

  return {
    ok: registered && present.length === skills.length,
    detail: `SKILL.md ${present.length}/${skills.length} (${present.join(', ')}) · external_dirs: ${registered}`,
  };
}

// ---------------------------------------------------------------------------
// Lapis 3 + probe diskriminatif — jalankan run via gateway
// ---------------------------------------------------------------------------
async function runGateway(instruction, { deadlineMs = 120_000, label = 'run' } = {}) {
  const idempotency = `nomadic-live-${crypto.randomBytes(8).toString('hex')}`;
  const create = await fetch(new URL('/v1/runs', apiUrl), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Idempotency-Key': idempotency,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ input: instruction, model: 'nomadic-compass-hermes' }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!create.ok) {
    return { ok: false, detail: `POST /v1/runs HTTP ${create.status}: ${(await create.text()).slice(0, 120)}` };
  }
  const { run_id: runId } = await create.json();
  if (!runId) return { ok: false, detail: 'gateway tidak mengembalikan run_id' };

  // Inference Atria (reasoning model + skill) bisa makan puluhan detik,
  // jadi polling dilakukan sabar hingga 120s, dengan progress counter.
  const deadline = Date.now() + deadlineMs;
  let lastStatus = null;
  let elapsed = 0;
  while (Date.now() < deadline) {
    const res = await fetch(new URL(`/v1/runs/${runId}`, apiUrl), {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const body = await res.json();
      lastStatus = body.status;
      if (body.status === 'completed') {
        return { ok: true, runId, output: body.output, detail: `run ${runId} completed dalam ~${elapsed}s` };
      }
      if (body.status === 'failed' || body.status === 'cancelled') {
        // Hentikan run menggantung (best-effort).
        await fetch(new URL(`/v1/runs/${runId}/stop`, apiUrl), {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}` },
        }).catch(() => {});
        return { ok: false, runId, detail: `run berakhir status ${body.status}: ${(body.error || '').slice(0, 160)}` };
      }
    }
    elapsed += 2;
    process.stdout.write(`    [${label}] ${elapsed}s (status: ${lastStatus || '…'})\r`);
    await new Promise((r) => setTimeout(r, 2000));
  }
  await fetch(new URL(`/v1/runs/${runId}/stop`, apiUrl), {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
  }).catch(() => {});
  process.stdout.write(' '.repeat(70) + '\r');
  return { ok: false, runId, detail: `deadline ${deadlineMs / 1000}s terlampaui (status terakhir: ${lastStatus})` };
}

// ===========================================================================
// Eksekusi
// ===========================================================================
console.log(`\n🔍 Verifikasi runtime Hermes — ${apiUrl}\n`);

const docker = await checkDocker();
report('Lapis 1 — Docker/container TCP', docker.ok, docker.detail);

const hermes = await checkHermes();
report('Lapis 2 — Hermes HTTP /health', hermes.ok, hermes.detail);

const skills = checkSkills();
report('Lapis 4 — skills ter-mount + terdaftar', skills.ok, skills.detail);

console.log('⏳ Lapis 3 — smoke-test inference ke Atria (reasoning model, bisa sampai ~2 menit)...');
const smoke = await runGateway('Reply with the single word READY.', { label: 'smoke' });
report('Lapis 3 — Atria inference end-to-end', smoke.ok, smoke.detail);

// Probe diskriminatif: instruction intent-only (sama persis dengan output
// buildHermesMissionInstruction di missions/route.ts) untuk kategori action.
// SKILL.md adalah source of truth kontrak output — output harus JSON valid
// berisi category/motivation/messageText, dan messageText label action
// menyebut "Nglakoni".
const intentOnlyInstruction = `Use the nomadic_mission_mentor skill.

Mission: Selesaikan modul autentikasi
Category: action
Notes: -

Return only the JSON defined by the skill's output format, with "category" set to action. No code fences, no extra fields.`;

console.log('⏳ Probe diskriminatif — mission mentor (kontrak SKILL.md)...');
const probe = await runGateway(intentOnlyInstruction, { label: 'probe' });

let probeOk = false;
let probeDetail = probe.detail;
if (probe.ok) {
  try {
    const parsed = JSON.parse(probe.output);
    const hasFields =
      parsed.category === 'action' &&
      typeof parsed.motivation === 'string' && parsed.motivation.length > 10 &&
      typeof parsed.messageText === 'string' && parsed.messageText.length > 10;
    const mentionsNglakoni = /Nglakoni/i.test(parsed.messageText || '');
    probeOk = hasFields && mentionsNglakoni;
    probeDetail = `category=${parsed.category} · motivation ${parsed.motivation?.length} chars · messageText ${parsed.messageText?.length} chars · menyebut "Nglakoni": ${mentionsNglakoni}`;
    if (!probeOk) {
      probeDetail += ` — OUTPUT: ${JSON.stringify(parsed).slice(0, 220)}`;
    }
  } catch (e) {
    probeDetail = `output bukan JSON valid: ${String(probe.output).slice(0, 220)}`;
  }
}
report('Probe — kontrak output SKILL.md (intent-only)', probeOk, probeDetail);

// ---------------------------------------------------------------------------
// Ringkasan
// ---------------------------------------------------------------------------
console.log('\n──────────────────────────────────────────────────────');
for (const r of results) {
  console.log(`${r.ok ? '✓' : '✗'} ${r.name}\n    ${r.detail}`);
}
console.log('──────────────────────────────────────────────────────');
const failed = results.filter((r) => !r.ok);
console.log(
  `\n${failed.length === 0 ? '✅ SEMUA Lapis SEHAT' : `⚠ ${failed.length} lapis bermasalah`}\n`
);
process.exit(failed.length === 0 ? 0 : 1);

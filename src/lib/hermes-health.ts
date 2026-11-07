import { readFileSync, statSync } from 'node:fs';
import { Socket } from 'node:net';
import { createHermesGatewayClient } from '@/lib/hermes/gateway-client';

export type HermesApiStatus = 'online' | 'offline';

export interface HermesHealthResult {
  status: HermesApiStatus;
  checkedAt: string;
}

export function isHermesWorkerEnabled(): boolean {
  return process.env.HERMES_WORKER_ENABLED === 'true';
}

function healthTimeoutMs(): number {
  const configured = Number(process.env.HERMES_HEALTH_TIMEOUT_MS || 800);
  if (!Number.isFinite(configured)) return 800;
  return Math.min(5_000, Math.max(100, Math.trunc(configured)));
}

export async function checkHermesApiHealth(): Promise<HermesHealthResult> {
  const checkedAt = new Date().toISOString();
  const rawUrl = process.env.HERMES_API_URL;
  const apiKey = process.env.HERMES_API_KEY;
  if (!rawUrl || !apiKey) return { status: 'offline', checkedAt };

  try {
    const baseUrl = new URL(rawUrl);
    if (!['http:', 'https:'].includes(baseUrl.protocol)) {
      return { status: 'offline', checkedAt };
    }
    const response = await fetch(new URL('/health', baseUrl), {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(healthTimeoutMs()),
    });
    if (!response.ok) return { status: 'offline', checkedAt };
    const body = (await response.json()) as { status?: unknown };
    return { status: body.status === 'ok' || body.status === 'healthy' ? 'online' : 'offline', checkedAt };
  } catch {
    return { status: 'offline', checkedAt };
  }
}

// ============================================================
// Layer 1 — Docker alive
//
// A raw TCP connect proves the container is running and its port
// mapping is up, independent of the HTTP layer. If this succeeds
// but Layer 2 fails, the container is up while the gateway inside
// it is not (or is still booting).
// ============================================================

function dockerTimeoutMs(): number {
  const configured = Number(process.env.HERMES_DOCKER_TIMEOUT_MS || 1_000);
  if (!Number.isFinite(configured)) return 1_000;
  return Math.min(5_000, Math.max(100, Math.trunc(configured)));
}

export async function checkDockerReachable(): Promise<boolean> {
  const rawUrl = process.env.HERMES_API_URL;
  if (!rawUrl) return false;
  try {
    const { hostname, port, protocol } = new URL(rawUrl);
    if (!['http:', 'https:'].includes(protocol)) return false;
    const target = port ? `${hostname}:${port}` : `${hostname}:${protocol === 'https:' ? '443' : '80'}`;
    return await new Promise<boolean>((resolve) => {
      const socket = new Socket();
      const settle = (ok: boolean) => {
        clearTimeout(timer);
        socket.destroy();
        resolve(ok);
      };
      const timer = setTimeout(() => settle(false), dockerTimeoutMs());
      socket.once('connect', () => settle(true));
      socket.once('error', () => settle(false));
      const [host, portText] = target.split(':');
      socket.connect(Number(portText), host);
    });
  } catch {
    return false;
  }
}

// ============================================================
// Layer 3 support — read the gateway config (no secrets)
//
// config.yaml holds provider/model metadata plus the skills
// external_dirs registration. API keys live in .env and are only
// referenced here by name (key_env), so this file is safe to read.
// The parser is intentionally minimal: it understands only the
// two top-level blocks we need, and degrades to null on anything
// unexpected rather than guessing.
// ============================================================

export interface HermesConfigInfo {
  providerName: string | null;
  model: string | null;
  providerBaseUrl: string | null;
  externalSkillDirs: string[];
}

const DEFAULT_CONFIG_PATH = './hermes-engine/.hermes-data/config.yaml';

function configPath(): string {
  return process.env.HERMES_CONFIG_PATH || DEFAULT_CONFIG_PATH;
}

function parseHermesConfig(text: string): HermesConfigInfo {
  const lines = text.split(/\r?\n/);
  const blockStack: Array<{ indent: number; key: string }> = [];
  let providerName: string | null = null;
  let modelDefault: string | null = null;
  let providerBaseUrl: string | null = null;
  let activeProviderName: string | null = null;
  const providerBaseUrls = new Map<string, string>();
  const externalSkillDirs: string[] = [];
  let inExternalDirs = false;
  const stripComment = (line: string): string => {
    // Buang komentar hanya di luar kutipan (config.yaml tidak punya key rahasia).
    let quote: string | null = null;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '#') {
        return line.slice(0, i);
      }
    }
    return line;
  };

  for (const raw of lines) {
    const withoutComment = stripComment(raw);
    if (!withoutComment.trim()) continue;
    const indent = withoutComment.length - withoutComment.trimStart().length;
    const content = withoutComment.trim();

    // Pop block stack to current indentation.
    while (blockStack.length && indent <= blockStack[blockStack.length - 1].indent) {
      blockStack.pop();
    }

    const path = blockStack.map((b) => b.key).join('.');

    // List item (mis. "  - /opt/nomadic/skills"). Harus ditangani sebelum
    // pencarian ':' karena item list tidak memilikinya — kalau tidak, item
    // ini terlewat dan externalSkillDirs tidak pernah terisi.
    if (content.startsWith('-')) {
      const item = content.slice(1).trim();
      if (inExternalDirs && path.endsWith('skills.external_dirs')) {
        externalSkillDirs.push(item);
      }
      continue;
    }

    const dashIndex = content.indexOf(':');
    if (dashIndex === -1) continue;
    const key = content.slice(0, dashIndex).trim();
    const value = content.slice(dashIndex + 1).trim();

    const fullPath = path ? `${path}.${key}` : key;
    if (value === '') {
      blockStack.push({ indent, key });
      inExternalDirs = fullPath === 'skills.external_dirs';
    } else if (fullPath === 'model.provider') {
      providerName = value.replace(/^["']|["']$/g, '');
      activeProviderName = providerName;
    } else if (fullPath === 'model.default') {
      modelDefault = value.replace(/^["']|["']$/g, '');
    } else if (key === 'base_url' && path.startsWith('providers.')) {
      // Simpan per-nama-provider; model:provider baru ter-resolve di
      // baris bawahnya (blok providers muncul lebih dulu di config).
      providerBaseUrls.set(path.slice('providers.'.length), value.replace(/^["']|["']$/g, ''));
    }
  }

  if (activeProviderName) {
    providerBaseUrl = providerBaseUrls.get(activeProviderName) ?? null;
  }

  return {
    providerName,
    model: modelDefault,
    providerBaseUrl,
    externalSkillDirs,
  };
}

export function readHermesConfig(): HermesConfigInfo | null {
  try {
    const text = readFileSync(configPath(), 'utf-8');
    return parseHermesConfig(text);
  } catch {
    return null;
  }
}

// ============================================================
// Layer 4 — skills present and registered
//
// SKILL.md presence proves the file is mounted; the external_dirs
// entry in config.yaml proves the gateway will index it. Both are
// required before a skill can load.
// ============================================================

const NOMADIC_SKILLS = [
  'nomadic_mission_mentor',
  'nomadic_socratic',
  'nomadic_project_evaluator',
  'nomadic_knowledge_vault',
] as const;

export type NomadicSkillName = (typeof NOMADIC_SKILLS)[number];

export interface SkillsLoadReport {
  skills: Record<NomadicSkillName, boolean>;
  registered: boolean;
}

const DEFAULT_SKILLS_PATH = './hermes-engine/skills';

function skillsPath(): string {
  return process.env.HERMES_SKILLS_PATH || DEFAULT_SKILLS_PATH;
}

export function checkSkillsLoaded(): SkillsLoadReport {
  const config = readHermesConfig();
  const registered =
    config !== null && config.externalSkillDirs.some((dir) => dir.includes('/opt/nomadic/skills'));

  const skills = Object.fromEntries(
    NOMADIC_SKILLS.map((name) => {
      try {
        return [name, statSync(`${skillsPath()}/${name}/SKILL.md`).isFile()];
      } catch {
        return [name, false];
      }
    })
  ) as SkillsLoadReport['skills'];

  return { skills, registered };
}

// ============================================================
// Layer 3 — provider reachable via a smoke-test run
//
// A tiny /v1/runs through the gateway exercises the whole chain
// (Hermes -> Atria) and is the only way Next.js can prove inference
// works without holding provider credentials itself. The output is
// intentionally not validated against the mission contract; we only
// care that the run reaches a terminal state.
// ============================================================

export interface ProviderReachability {
  reachable: boolean;
  runId: string | null;
  error: string | null;
}

// Atria-Dawn-Preview adalah reasoning model: inference melalui gateway
// terukur ~30–100s (skill context selalu diload), jadi default 60s. Lebih
// baik endpoint diagnostik menunggu dan melaporkan keadaan sebenarnya,
// daripada false negative "unreachable" hanya karena model lambat.
function providerProbeTimeoutMs(): number {
  const configured = Number(process.env.HERMES_PROVIDER_PROBE_TIMEOUT_MS || 60_000);
  if (!Number.isFinite(configured)) return 60_000;
  return Math.min(180_000, Math.max(5_000, Math.trunc(configured)));
}

export async function checkProviderReachable(): Promise<ProviderReachability> {
  const client = createHermesGatewayClient();
  if (!client) {
    return { reachable: false, runId: null, error: 'Hermes client not configured' };
  }

  let runId: string;
  try {
    runId = await client.startRun('health-probe', 1, 'Reply with the single word READY.');
  } catch (error) {
    return {
      reachable: false,
      runId: null,
      error: error instanceof Error ? error.message : 'Failed to start probe run',
    };
  }

  const deadline = Date.now() + providerProbeTimeoutMs();
  let lastError: string | null = null;
  try {
    while (Date.now() < deadline) {
      const response = await fetch(`${process.env.HERMES_API_URL}/v1/runs/${runId}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${process.env.HERMES_API_KEY}` },
        signal: AbortSignal.timeout(5_000),
      });
      if (response.ok) {
        const payload = (await response.json()) as { status?: string };
        if (payload.status === 'completed') {
          return { reachable: true, runId, error: null };
        }
        if (payload.status === 'failed' || payload.status === 'cancelled') {
          lastError = `probe run ended with status ${payload.status}`;
          break;
        }
      } else {
        lastError = `probe status HTTP ${response.status}`;
      }
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  } catch (error) {
    lastError = error instanceof Error ? error.message : 'Probe polling failed';
  }

  // Hentikan run yang masih menggantung agar tidak menyumbang antrean.
  try {
    await client.stopRun(runId);
  } catch {
    // Best-effort cleanup; status report sudah cukup.
  }

  return {
    reachable: false,
    runId,
    error: lastError || 'Probe did not complete within the deadline',
  };
}

// ============================================================
// Stack health orchestrator (4 layers)
// ============================================================

export interface HermesStackHealth {
  checkedAt: string;
  service: 'healthy' | 'degraded' | 'unhealthy';
  docker: 'healthy' | 'unhealthy';
  hermes: 'healthy' | 'unhealthy';
  provider: {
    name: string | null;
    model: string | null;
    baseUrl: string | null;
    reachable: boolean;
    error: string | null;
  };
  skills: Record<NomadicSkillName, boolean>;
  skillsRegistered: boolean;
}

export async function checkHermesStackHealth(): Promise<HermesStackHealth> {
  const checkedAt = new Date().toISOString();
  const config = readHermesConfig();
  const { skills, registered } = checkSkillsLoaded();

  const dockerOk = await checkDockerReachable();
  const apiHealth = await checkHermesApiHealth();
  const hermesOk = apiHealth.status === 'online';

  // Lapisan Atria hanya bermakna bila gateway hidup; jika tidak, tidak
  // ada jalur untuk menjangkaunya.
  const provider = hermesOk
    ? await checkProviderReachable()
    : { reachable: false, runId: null, error: 'Hermes gateway offline' };

  const allSkillsLoaded = registered && Object.values(skills).every(Boolean);
  const service: HermesStackHealth['service'] = !dockerOk
    ? 'unhealthy'
    : !hermesOk
      ? 'unhealthy'
      : !provider.reachable || !allSkillsLoaded
        ? 'degraded'
        : 'healthy';

  return {
    checkedAt,
    service,
    docker: dockerOk ? 'healthy' : 'unhealthy',
    hermes: hermesOk ? 'healthy' : 'unhealthy',
    provider: {
      name: config?.providerName ?? null,
      model: config?.model ?? null,
      baseUrl: config?.providerBaseUrl ?? null,
      reachable: provider.reachable,
      error: provider.error,
    },
    skills,
    skillsRegistered: registered,
  };
}

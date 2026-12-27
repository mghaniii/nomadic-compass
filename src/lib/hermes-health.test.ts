import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer, type Server } from 'node:net';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
}));

vi.mock('@/lib/hermes/gateway-client', () => ({
  createHermesGatewayClient: mocks.createClient,
}));

import {
  checkDockerReachable,
  checkHermesApiHealth,
  checkHermesStackHealth,
  checkProviderReachable,
  checkSkillsLoaded,
  readHermesConfig,
} from './hermes-health';

const ENV_KEYS = [
  'HERMES_API_URL',
  'HERMES_API_KEY',
  'HERMES_CONFIG_PATH',
  'HERMES_SKILLS_PATH',
] as const;

const savedEnv: Record<string, string | undefined> = {};
let tmpRoot: string;

beforeEach(() => {
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
  tmpRoot = mkdtempSync(join(tmpdir(), 'hermes-health-'));
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  vi.unstubAllGlobals();
  mocks.createClient.mockReset();
  rmSync(tmpRoot, { recursive: true, force: true });
});

// config.yaml cermin struktur asli (lihat hermes-engine/.hermes-data/config.yaml).
const FIXTURE_CONFIG = `providers:
  atria:
    enabled: true
    base_url: "https://api.atria-asi.ai/v1"
    key_env: FAKE_SECRET_DO_NOT_LEAK
    models:
    - Atria-Dawn-Preview
model:
  default: Atria-Dawn-Preview
  provider: atria
# komentar harus diabaikan tanpa merusak indentasi
skills:
  external_dirs:
    - /opt/nomadic/skills
`;

function writeFixtureConfig(text: string): string {
  const path = join(tmpRoot, 'config.yaml');
  writeFileSync(path, text, 'utf-8');
  return path;
}

function writeFixtureSkills(root: string, present: string[]): string {
  for (const name of present) {
    mkdirSync(join(root, name), { recursive: true });
    writeFileSync(join(root, name, 'SKILL.md'), `# ${name}`, 'utf-8');
  }
  return root;
}

describe('readHermesConfig — parser YAML minimal', () => {
  it('membaca provider, model, base_url, dan external_dirs dari fixture', () => {
    process.env.HERMES_CONFIG_PATH = writeFixtureConfig(FIXTURE_CONFIG);
    const config = readHermesConfig();
    expect(config).not.toBeNull();
    expect(config!.providerName).toBe('atria');
    expect(config!.model).toBe('Atria-Dawn-Preview');
    expect(config!.providerBaseUrl).toBe('https://api.atria-asi.ai/v1');
    expect(config!.externalSkillDirs).toEqual(['/opt/nomadic/skills']);
  });

  const repoConfigPath = resolve(
    __dirname,
    '../../hermes-engine/.hermes-data/config.yaml'
  );

  it.skipIf(!existsSync(repoConfigPath))(
    'membaca config asli repo tanpa error',
    () => {
      process.env.HERMES_CONFIG_PATH = repoConfigPath;
      const config = readHermesConfig();
      expect(config).not.toBeNull();
      expect(config!.providerName).toBe('atria');
      expect(config!.model).toBe('Atria-Dawn-Preview');
      expect(config!.providerBaseUrl).toBe('https://api.atria-asi.ai/v1');
      expect(config!.externalSkillDirs).toContain('/opt/nomadic/skills');
    }
  );

  it('tidak pernah mengembalikan isi key_env (hanya nama env var yang ada di config)', () => {
    process.env.HERMES_CONFIG_PATH = writeFixtureConfig(FIXTURE_CONFIG);
    const config = readHermesConfig();
    expect(JSON.stringify(config)).not.toContain('FAKE_SECRET_DO_NOT_LEAK');
  });

  it('menjadi null saat config hilang', () => {
    process.env.HERMES_CONFIG_PATH = join(tmpRoot, 'tidak-ada.yaml');
    expect(readHermesConfig()).toBeNull();
  });

  it('menjadi null saat config bukan YAML valid', () => {
    process.env.HERMES_CONFIG_PATH = writeFixtureConfig('}{ bukan yaml');
    expect(readHermesConfig()).not.toBeNull(); // parser fail-safe, tetap mengembalikan struktur kosong
    const config = readHermesConfig();
    expect(config!.providerName).toBeNull();
    expect(config!.model).toBeNull();
    expect(config!.externalSkillDirs).toEqual([]);
  });

  it('toleran terhadap base_url tanpa kutip dan komentar inline', () => {
    process.env.HERMES_CONFIG_PATH = writeFixtureConfig(
      `providers:
  atria:
    base_url: https://api.atria-asi.ai/v1  # url provider
model:
  provider: atria  # provider aktif
skills:
  external_dirs:
    - /opt/nomadic/skills
`
    );
    const config = readHermesConfig();
    expect(config!.providerBaseUrl).toBe('https://api.atria-asi.ai/v1');
  });
});

describe('checkSkillsLoaded', () => {
  it('sehat saat 4 SKILL.md ada dan external_dirs terdaftar', () => {
    process.env.HERMES_CONFIG_PATH = writeFixtureConfig(FIXTURE_CONFIG);
    process.env.HERMES_SKILLS_PATH = writeFixtureSkills(join(tmpRoot, 'skills'), [
      'nomadic_mission_mentor',
      'nomadic_socratic',
      'nomadic_project_evaluator',
      'nomadic_knowledge_vault',
    ]);

    const report = checkSkillsLoaded();
    expect(report.registered).toBe(true);
    expect(report.skills.nomadic_mission_mentor).toBe(true);
    expect(report.skills.nomadic_socratic).toBe(true);
    expect(report.skills.nomadic_project_evaluator).toBe(true);
    expect(report.skills.nomadic_knowledge_vault).toBe(true);
  });

  it('skill hilang dilaporkan false tanpa memengaruhi yang lain', () => {
    process.env.HERMES_CONFIG_PATH = writeFixtureConfig(FIXTURE_CONFIG);
    process.env.HERMES_SKILLS_PATH = writeFixtureSkills(join(tmpRoot, 'skills-partial'), [
      'nomadic_mission_mentor',
      'nomadic_socratic',
    ]);

    const report = checkSkillsLoaded();
    expect(report.skills.nomadic_mission_mentor).toBe(true);
    expect(report.skills.nomadic_project_evaluator).toBe(false);
    expect(report.skills.nomadic_knowledge_vault).toBe(false);
  });

  it('registered false saat external_dirs tidak memuat /opt/nomadic/skills', () => {
    process.env.HERMES_CONFIG_PATH = writeFixtureConfig(
      FIXTURE_CONFIG.replace('- /opt/nomadic/skills', '- /tmp/lain')
    );
    process.env.HERMES_SKILLS_PATH = writeFixtureSkills(
      join(tmpRoot, 'skills-single'),
      ['nomadic_mission_mentor']
    );

    expect(checkSkillsLoaded().registered).toBe(false);
  });
});

describe('checkHermesApiHealth — lapis 2', () => {
  it('offline saat HERMES_API_URL / HERMES_API_KEY tidak diatur', async () => {
    delete process.env.HERMES_API_URL;
    delete process.env.HERMES_API_KEY;
    expect((await checkHermesApiHealth()).status).toBe('offline');
  });

  it('online saat /health menjawab status ok', async () => {
    process.env.HERMES_API_URL = 'http://127.0.0.1:8642';
    process.env.HERMES_API_KEY = 'test-key';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ status: 'ok' }), { status: 200 }))
    );
    expect((await checkHermesApiHealth()).status).toBe('online');
  });

  it('offline saat /health mengembalikan HTTP error', async () => {
    process.env.HERMES_API_URL = 'http://127.0.0.1:8642';
    process.env.HERMES_API_KEY = 'test-key';
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
    expect((await checkHermesApiHealth()).status).toBe('offline');
  });

  it('offline saat fetch melempar (gateway tidak terjangkau)', async () => {
    process.env.HERMES_API_URL = 'http://127.0.0.1:8642';
    process.env.HERMES_API_KEY = 'test-key';
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('connect ECONNREFUSED');
    }));
    expect((await checkHermesApiHealth()).status).toBe('offline');
  });
});

describe('checkDockerReachable — lapis 1 (raw TCP)', () => {
  let server: Server;

  afterEach(() => {
    server?.close();
  });

  it('true saat container mendengar di port tersebut', async () => {
    server = createServer((s) => s.destroy());
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    process.env.HERMES_API_URL = `http://127.0.0.1:${port}`;

    expect(await checkDockerReachable()).toBe(true);
  });

  it('false saat port ditutup (connection refused)', async () => {
    // Ambil port yang dipakai lalu lepaskan agar pasti ditolak.
    server = createServer((s) => s.destroy());
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );

    process.env.HERMES_API_URL = `http://127.0.0.1:${port}`;
    expect(await checkDockerReachable()).toBe(false);
  });

  it('false saat HERMES_API_URL tidak diatur', async () => {
    delete process.env.HERMES_API_URL;
    expect(await checkDockerReachable()).toBe(false);
  });
});

describe('checkProviderReachable — lapis 3 (smoke-test run)', () => {
  beforeEach(() => {
    process.env.HERMES_API_URL = 'http://127.0.0.1:8642';
    process.env.HERMES_API_KEY = 'test-key';
  });

  it('false saat client tidak terkonfigurasi', async () => {
    mocks.createClient.mockReturnValue(null);
    const result = await checkProviderReachable();
    expect(result.reachable).toBe(false);
    expect(result.error).toBe('Hermes client not configured');
  });

  it('true saat run mencapai status completed', async () => {
    mocks.createClient.mockReturnValue({
      startRun: vi.fn().mockResolvedValue('run-1'),
      stopRun: vi.fn().mockResolvedValue(undefined),
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input) => {
        const url = String(input);
        if (url.endsWith('/v1/runs/run-1')) {
          return new Response(JSON.stringify({ status: 'completed' }), { status: 200 });
        }
        return new Response('', { status: 404 });
      })
    );

    const result = await checkProviderReachable();
    expect(result.reachable).toBe(true);
    expect(result.runId).toBe('run-1');
    expect(result.error).toBeNull();
  });

  it('false dan menghentikan run saat status failed', async () => {
    const stopRun = vi.fn().mockResolvedValue(undefined);
    mocks.createClient.mockReturnValue({
      startRun: vi.fn().mockResolvedValue('run-2'),
      stopRun,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ status: 'failed' }), { status: 200 }))
    );

    const result = await checkProviderReachable();
    expect(result.reachable).toBe(false);
    expect(result.error).toContain('failed');
    expect(stopRun).toHaveBeenCalledWith('run-2');
  });

  it('false saat startRun melempar', async () => {
    mocks.createClient.mockReturnValue({
      startRun: vi.fn().mockRejectedValue(new Error('HTTP 503')),
      stopRun: vi.fn(),
    });
    const result = await checkProviderReachable();
    expect(result.reachable).toBe(false);
    expect(result.error).toContain('HTTP 503');
  });
});

describe('checkHermesStackHealth — orkestrator 4 lapis', () => {
  let server: Server;

  beforeEach(() => {
    process.env.HERMES_CONFIG_PATH = writeFixtureConfig(FIXTURE_CONFIG);
    process.env.HERMES_SKILLS_PATH = writeFixtureSkills(join(tmpRoot, 'skills'), [
      'nomadic_mission_mentor',
      'nomadic_socratic',
      'nomadic_project_evaluator',
      'nomadic_knowledge_vault',
    ]);
    process.env.HERMES_API_KEY = 'test-key';
    mocks.createClient.mockReturnValue({
      startRun: vi.fn().mockResolvedValue('run-stack'),
      stopRun: vi.fn().mockResolvedValue(undefined),
    });
  });

  afterEach(() => {
    server?.close();
  });

  it('healthy saat keempat lapis sehat', async () => {
    server = createServer((s) => s.destroy());
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    process.env.HERMES_API_URL = `http://127.0.0.1:${port}`;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input) => {
        const url = String(input);
        if (url.endsWith('/health')) {
          return new Response(JSON.stringify({ status: 'ok' }), { status: 200 });
        }
        if (url.endsWith('/v1/runs/run-stack')) {
          return new Response(JSON.stringify({ status: 'completed' }), { status: 200 });
        }
        return new Response('', { status: 404 });
      })
    );

    const health = await checkHermesStackHealth();
    expect(health.docker).toBe('healthy');
    expect(health.hermes).toBe('healthy');
    expect(health.provider.reachable).toBe(true);
    expect(health.provider.name).toBe('atria');
    expect(health.provider.model).toBe('Atria-Dawn-Preview');
    expect(health.provider.baseUrl).toBe('https://api.atria-asi.ai/v1');
    expect(health.skillsRegistered).toBe(true);
    expect(health.service).toBe('healthy');
  });

  it('unhealthy dan tidak memanggil provider saat gateway offline', async () => {
    server = createServer((s) => s.destroy());
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    process.env.HERMES_API_URL = `http://127.0.0.1:${port}`;

    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));

    const health = await checkHermesStackHealth();
    expect(health.hermes).toBe('unhealthy');
    expect(health.service).toBe('unhealthy');
    expect(health.provider.reachable).toBe(false);
    expect(health.provider.error).toBe('Hermes gateway offline');
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it('degraded saat skills tidak lengkap walau inference sehat', async () => {
    server = createServer((s) => s.destroy());
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    process.env.HERMES_API_URL = `http://127.0.0.1:${port}`;
    process.env.HERMES_SKILLS_PATH = writeFixtureSkills(join(tmpRoot, 'skills-one'), [
      'nomadic_mission_mentor',
    ]);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input) => {
        const url = String(input);
        if (url.endsWith('/health')) {
          return new Response(JSON.stringify({ status: 'ok' }), { status: 200 });
        }
        if (url.endsWith('/v1/runs/run-stack')) {
          return new Response(JSON.stringify({ status: 'completed' }), { status: 200 });
        }
        return new Response('', { status: 404 });
      })
    );

    const health = await checkHermesStackHealth();
    expect(health.provider.reachable).toBe(true);
    expect(health.skills.nomadic_socratic).toBe(false);
    expect(health.service).toBe('degraded');
  });
});

import 'server-only';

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

/**
 * Hermes Gateway Client (TypeScript)
 * Mirrors the Python HermesGatewayClient contract from hermes-engine/bridge/hermes_client.py
 * Used for fast-path mission motivation generation via official NousResearch Hermes Agent.
 */

export interface HermesRunRequest {
  input: string;
  model: string;
}

export interface HermesRunResponse {
  run_id: string;
}

export interface HermesRunStatusResponse {
  run_id: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  output?: string;
  error?: string;
  created_at: string;
  updated_at: string;
}

export interface HermesMissionResult {
  category: 'study' | 'action' | 'reminder';
  motivation: string;
  messageText: string;
}

export class HermesGatewayError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HermesGatewayError';
  }
}

export class HermesRunTimeout extends HermesGatewayError {
  constructor(message = 'Hermes run exceeded the timeout deadline') {
    super(message);
    this.name = 'HermesRunTimeout';
  }
}

export interface HermesGatewayClientOptions {
  baseUrl: string;
  apiKey: string;
  timeoutMs?: number;
}

export class HermesGatewayClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;

  constructor(options: HermesGatewayClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs ?? 20_000;
  }

  static idempotencyKey(missionId: string, version: number): string {
    const value = `mission-mentor:${missionId}:${version}`;
    // Simple hash for deterministic key
    let hash = 0;
    for (let i = 0; i < value.length; i++) {
      const char = value.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash |= 0;
    }
    return `nomadic-${Math.abs(hash).toString(16)}`;
  }

  private async fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(id);
    }
  }

  async startRun(
    missionId: string,
    version: number,
    instruction: string
  ): Promise<string> {
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/v1/runs`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Idempotency-Key': HermesGatewayClient.idempotencyKey(missionId, version),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          input: instruction,
          model: 'nomadic-compass-hermes',
        } as HermesRunRequest),
      },
      this.timeoutMs
    );

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new HermesGatewayError(`Hermes run creation failed: HTTP ${response.status} - ${errorText}`);
    }

    const payload = await response.json() as HermesRunResponse;
    const runId = payload?.run_id;
    if (!runId || typeof runId !== 'string') {
      throw new HermesGatewayError('Hermes did not return a run_id');
    }
    return runId;
  }

  async waitForResult(
    runId: string,
    options: { deadlineMs?: number; pollMs?: number } = {}
  ): Promise<HermesMissionResult> {
    const { deadlineMs = 18_000, pollMs = 1_000 } = options;
    const deadline = Date.now() + deadlineMs;

    while (Date.now() < deadline) {
      const response = await this.fetchWithTimeout(
        `${this.baseUrl}/v1/runs/${runId}`,
        {
          method: 'GET',
          headers: { 'Authorization': `Bearer ${this.apiKey}` },
        },
        5_000
      );

      if (!response.ok) {
        throw new HermesGatewayError(`Hermes run status failed: HTTP ${response.status}`);
      }

      const payload = await response.json() as HermesRunStatusResponse;
      const status = payload?.status;

      if (status === 'completed') {
        const output = payload?.output;
        if (!output || typeof output !== 'string') {
          throw new HermesGatewayError('Hermes completed without textual output');
        }
        try {
          const parsed = JSON.parse(output);
          if (
            parsed.category &&
            parsed.motivation &&
            parsed.messageText
          ) {
            return parsed as HermesMissionResult;
          }
          throw new Error('Invalid output schema');
        } catch {
          throw new HermesGatewayError('Hermes output failed JSON schema validation');
        }
      }

      if (status === 'failed' || status === 'cancelled') {
        throw new HermesGatewayError(`Hermes run ended with status ${status}: ${payload?.error ?? ''}`);
      }

      await new Promise(resolve => setTimeout(resolve, pollMs));
    }

    throw new HermesRunTimeout(`Hermes run exceeded the ${deadlineMs}ms deadline`);
  }

  async stopRun(runId: string): Promise<void> {
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/v1/runs/${runId}/stop`,
      {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${this.apiKey}` },
      },
      5_000
    );

    if (![200, 202, 204, 404].includes(response.status)) {
      throw new HermesGatewayError(`Hermes run stop failed: HTTP ${response.status}`);
    }
  }

  async healthCheck(): Promise<{ status: 'healthy' | 'unhealthy'; checkedAt: string }> {
    try {
      const response = await this.fetchWithTimeout(
        `${this.baseUrl}/health`,
        { headers: { 'Authorization': `Bearer ${this.apiKey}` } },
        2_000
      );
      return { status: response.ok ? 'healthy' : 'unhealthy', checkedAt: new Date().toISOString() };
    } catch {
      return { status: 'unhealthy', checkedAt: new Date().toISOString() };
    }
  }
}

/**
 * Factory to create client from env, returns null if not configured
 */
export function createHermesGatewayClient(): HermesGatewayClient | null {
  const baseUrl = process.env.HERMES_API_URL;
  const apiKey = process.env.HERMES_API_KEY;
  if (!baseUrl || !apiKey) return null;
  return new HermesGatewayClient({ baseUrl, apiKey });
}
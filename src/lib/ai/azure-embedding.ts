/**
 * Nomadic Compass: Azure OpenAI Embedding Client (Dedicated 1536D)
 * Master Specification v2.5.0 - Section 3.1.1
 * 
 * CRITICAL RULE (PRD §3.1.1):
 * Embedding provider terpisah dari LLM Gateway.
 * Embedding TIDAK mengikuti mekanisme failover multi-provider (A -> B -> C).
 * Satu corpus vector harus menggunakan satu kombinasi embedding model + dimensi yang konsisten.
 * 
 * Default:
 * Provider   = Azure OpenAI
 * Model      = text-embedding-3-small
 * Dimensions = 1536
 * Version    = v1
 */

import { AzureOpenAI } from "openai";
import { globalQuotaGuard } from "./quota-guard";

export const AZURE_EMBEDDING_DIMENSIONS = 1536;
export const DEFAULT_AZURE_EMBEDDING_MODEL = "text-embedding-3-small";
export const DEFAULT_AZURE_API_VERSION = "2024-02-01";
export const MAX_EMBEDDING_INPUT_CHARS = 2000; // ~500 tokens, standard semantic chunk/query ceiling

export class AzureEmbeddingError extends Error {
  public readonly code?: string;
  public readonly status?: number;

  constructor(message: string, code?: string, status?: number) {
    super(message);
    this.name = "AzureEmbeddingError";
    this.code = code;
    this.status = status;
  }
}

export class EmbeddingDimensionMismatchError extends AzureEmbeddingError {
  constructor(actual: number, expected = AZURE_EMBEDDING_DIMENSIONS) {
    super(
      `Embedding vector dimension mismatch: expected ${expected}, got ${actual}. Corpus vector integrity violated.`,
      "DIMENSION_MISMATCH",
      500
    );
    this.name = "EmbeddingDimensionMismatchError";
  }
}

export interface AzureEmbeddingOptions {
  timeoutMs?: number;
  batchSize?: number;
}

export interface AzureEmbeddingConfig {
  endpoint?: string;
  deployment: string;
  apiVersion: string;
  dimensions: number;
}

// In-memory cached client
let _cachedClient: AzureOpenAI | null = null;
let _cachedKey: string | null = null;

function cleanEnvVar(val: string | undefined): string {
  if (!val) return "";
  return val.trim().replace(/^["']|["']$/g, "").trim();
}

function resolveDeploymentName(): string {
  const candidate =
    process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT_NAME ||
    process.env.AZURE_OPENAI_DEPLOYMENT_NAME ||
    process.env.AZURE_OPENAI_EMBEDDING_MODEL ||
    process.env.AZURE_OPENAI_DEPLOYMENT ||
    process.env.AZURE_EMBEDDING_DEPLOYMENT_NAME;
  return cleanEnvVar(candidate) || DEFAULT_AZURE_EMBEDDING_MODEL;
}

function resolveEndpoint(): string {
  const candidate =
    process.env.AZURE_OPENAI_ENDPOINT ||
    process.env.AZURE_ENDPOINT ||
    process.env.AZURE_OPENAI_BASE_URL;
  return cleanEnvVar(candidate);
}

function resolveApiKey(): string {
  const candidate =
    process.env.AZURE_OPENAI_API_KEY ||
    process.env.AZURE_API_KEY;
  return cleanEnvVar(candidate);
}

export function isAzureEmbeddingConfigured(): boolean {
  return Boolean(
    resolveApiKey() &&
    resolveEndpoint()
  );
}

export function getAzureEmbeddingConfig(): AzureEmbeddingConfig {
  return {
    endpoint: resolveEndpoint(),
    deployment: resolveDeploymentName(),
    apiVersion: cleanEnvVar(process.env.AZURE_OPENAI_API_VERSION) || DEFAULT_AZURE_API_VERSION,
    dimensions: AZURE_EMBEDDING_DIMENSIONS,
  };
}

export function getAzureEmbeddingClient(): AzureOpenAI {
  const apiKey = resolveApiKey();
  const endpoint = resolveEndpoint();
  const apiVersion = cleanEnvVar(process.env.AZURE_OPENAI_API_VERSION) || DEFAULT_AZURE_API_VERSION;
  const deployment = resolveDeploymentName();

  if (!apiKey || !endpoint) {
    throw new AzureEmbeddingError(
      "Kredensial Azure OpenAI Embedding belum dikonfigurasi (AZURE_OPENAI_API_KEY / AZURE_OPENAI_ENDPOINT).",
      "MISSING_CREDENTIALS",
      500
    );
  }

  // Cache key based on credentials & endpoint
  const cacheSignature = `${apiKey}:${endpoint}:${apiVersion}:${deployment}`;
  if (_cachedClient && _cachedKey === cacheSignature) {
    return _cachedClient;
  }

  const cleanEndpoint = endpoint.trim().replace(/\/+$/, "");
  const azureBaseURL = cleanEndpoint.endsWith("/openai") ? cleanEndpoint : `${cleanEndpoint}/openai`;

  _cachedClient = new AzureOpenAI({
    apiKey,
    baseURL: azureBaseURL,
    apiVersion,
    deployment,
  });
  _cachedKey = cacheSignature;

  return _cachedClient;
}

/**
 * Builds request payload for Azure OpenAI embeddings.
 * Avoids sending 'dimensions' parameter to ada-002 models which do not support it.
 */
function buildEmbeddingPayload(
  model: string,
  input: string | string[],
  includeDimensions: boolean
): { model: string; input: string | string[]; dimensions?: number } {
  const isAda = model.toLowerCase().includes("ada");
  if (includeDimensions && !isAda) {
    return { model, input, dimensions: AZURE_EMBEDDING_DIMENSIONS };
  }
  return { model, input };
}

/**
 * Validates that an embedding vector strictly matches 1536 dimensions.
 */
export function validateEmbeddingVector(vector: number[]): void {
  if (!Array.isArray(vector)) {
    throw new AzureEmbeddingError("Hasil embedding bukan array angka valid.", "INVALID_VECTOR", 500);
  }
  if (vector.length !== AZURE_EMBEDDING_DIMENSIONS) {
    throw new EmbeddingDimensionMismatchError(vector.length, AZURE_EMBEDDING_DIMENSIONS);
  }
}

/**
 * Sanitizes input string for embedding: trims whitespace, replaces newlines,
 * and enforces maximum character ceiling to prevent cost explosions.
 */
export function sanitizeInputText(
  text: string,
  maxChars = MAX_EMBEDDING_INPUT_CHARS
): string {
  const cleaned = text.replace(/\r\n/g, "\n").trim();
  if (!cleaned) {
    throw new AzureEmbeddingError("Input teks untuk embedding tidak boleh kosong.", "EMPTY_INPUT", 400);
  }
  if (cleaned.length > maxChars) {
    throw new AzureEmbeddingError(
      `Input teks untuk embedding terlalu panjang (${cleaned.length} karakter, maksimal ${maxChars} karakter).`,
      "INPUT_TOO_LONG",
      400
    );
  }
  return cleaned;
}

/**
 * Generates a 1536D embedding vector for a single text input.
 * Strict dimension validation and daily quota budget are enforced (PRD §3.1.1 & §3.1.5).
 */
export async function generateEmbedding(
  text: string,
  options: AzureEmbeddingOptions = {}
): Promise<number[]> {
  const sanitized = sanitizeInputText(text);
  const estimatedTokens = Math.max(1, Math.ceil(sanitized.length / 4));

  if (!globalQuotaGuard.checkEmbeddingQuota(estimatedTokens)) {
    throw new AzureEmbeddingError(
      "Kuota harian Azure OpenAI Embedding telah tercapai. Permintaan dibatasi untuk menjaga keamanan biaya.",
      "QUOTA_EXCEEDED",
      429
    );
  }

  const client = getAzureEmbeddingClient();
  const config = getAzureEmbeddingConfig();

  try {
    let response;
    try {
      response = await client.embeddings.create(
        buildEmbeddingPayload(config.deployment, sanitized, true),
        { timeout: options.timeoutMs ?? 25_000 }
      );
    } catch (createErr: unknown) {
      const errMsg = createErr instanceof Error ? createErr.message : String(createErr);
      if (errMsg.toLowerCase().includes("dimensions") || errMsg.toLowerCase().includes("unrecognized")) {
        response = await client.embeddings.create(
          buildEmbeddingPayload(config.deployment, sanitized, false),
          { timeout: options.timeoutMs ?? 25_000 }
        );
      } else {
        throw createErr;
      }
    }

    const embedding = response.data?.[0]?.embedding;
    if (!embedding) {
      throw new AzureEmbeddingError("Azure OpenAI tidak mengembalikan data embedding.", "EMPTY_RESPONSE", 502);
    }

    validateEmbeddingVector(embedding);

    // Track consumed token budget
    const consumedTokens = (response as unknown as { usage?: { total_tokens?: number } }).usage?.total_tokens ?? estimatedTokens;
    globalQuotaGuard.consumeEmbeddingQuota(consumedTokens);

    return embedding;
  } catch (err: unknown) {
    if (err instanceof AzureEmbeddingError) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    // Strict rule: DO NOT failover to other providers. Fail safely.
    throw new AzureEmbeddingError(
      `Azure OpenAI Embedding gagal [Deployment: "${config.deployment}", Endpoint: "${config.endpoint}"]: ${msg}`,
      "AZURE_EMBEDDING_FAILED",
      502
    );
  }
}

/**
 * Generates 1536D embedding vectors for a batch of text inputs.
 * Splits requests into chunks of batchSize (default 16) to respect API quotas.
 */
export async function generateBatchEmbeddings(
  texts: string[],
  options: AzureEmbeddingOptions = {}
): Promise<number[][]> {
  if (!texts || texts.length === 0) {
    return [];
  }

  const sanitizedTexts = texts.map((t) => sanitizeInputText(t));
  const totalEstimatedTokens = sanitizedTexts.reduce(
    (sum, t) => sum + Math.max(1, Math.ceil(t.length / 4)),
    0
  );

  if (!globalQuotaGuard.checkEmbeddingQuota(totalEstimatedTokens)) {
    throw new AzureEmbeddingError(
      "Kuota harian Azure OpenAI Embedding tidak mencukupi untuk memproses batch dokumen ini.",
      "QUOTA_EXCEEDED",
      429
    );
  }

  const batchSize = Math.max(1, Math.min(options.batchSize ?? 16, 64));
  const client = getAzureEmbeddingClient();
  const config = getAzureEmbeddingConfig();
  const allEmbeddings: number[][] = [];

  for (let i = 0; i < sanitizedTexts.length; i += batchSize) {
    const chunk = sanitizedTexts.slice(i, i + batchSize);

    try {
      let response;
      try {
        response = await client.embeddings.create(
          buildEmbeddingPayload(config.deployment, chunk, true),
          { timeout: options.timeoutMs ?? 30_000 }
        );
      } catch (createErr: unknown) {
        const errMsg = createErr instanceof Error ? createErr.message : String(createErr);
        if (errMsg.toLowerCase().includes("dimensions") || errMsg.toLowerCase().includes("unrecognized")) {
          response = await client.embeddings.create(
            buildEmbeddingPayload(config.deployment, chunk, false),
            { timeout: options.timeoutMs ?? 30_000 }
          );
        } else {
          throw createErr;
        }
      }

      // Sort by index to maintain deterministic order
      const sortedData = [...response.data].sort((a, b) => a.index - b.index);

      for (const item of sortedData) {
        validateEmbeddingVector(item.embedding);
        allEmbeddings.push(item.embedding);
      }

      // Track consumed token budget per batch
      const batchEstimated = chunk.reduce((sum, t) => sum + Math.max(1, Math.ceil(t.length / 4)), 0);
      const batchConsumed = (response as unknown as { usage?: { total_tokens?: number } }).usage?.total_tokens ?? batchEstimated;
      globalQuotaGuard.consumeEmbeddingQuota(batchConsumed);
    } catch (err: unknown) {
      if (err instanceof AzureEmbeddingError) {
        throw err;
      }
      const msg = err instanceof Error ? err.message : String(err);
      throw new AzureEmbeddingError(
        `Azure OpenAI Batch Embedding gagal pada indeks [${i}-${i + chunk.length}]: ${msg}`,
        "AZURE_BATCH_EMBEDDING_FAILED",
        502
      );
    }
  }

  return allEmbeddings;
}

/**
 * Reset client cache (useful for testing or env changes)
 */
export function resetAzureEmbeddingCache(): void {
  _cachedClient = null;
  _cachedKey = null;
}

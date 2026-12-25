import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Token attempt kuis Zen Focus: ditandatangani server agar client tidak bisa
 * mengarang daftar item, learner, atau topik saat submit jawaban.
 * Tidak butuh tabel attempt baru — attempt_id dibawa di token dan dipakai
 * untuk mengelompokkan recall_events + idempotensi RPC finalisasi.
 */
export interface ZenQuizAttemptPayload {
  attemptId: string;
  learnerId: string;
  topicId: string | null;
  itemIds: string[];
  /** Unix epoch milliseconds */
  exp: number;
}

const TOKEN_VERSION = 'v1';
const DEFAULT_TTL_MS = 2 * 60 * 60 * 1000; // 2 jam
const DEV_FALLBACK_SECRET = 'nomadic-compass-dev-zen-quiz-attempt-secret';

function resolveSecret(explicit?: string): string | null {
  if (explicit) return explicit;
  if (process.env.ZEN_QUIZ_ATTEMPT_SECRET) return process.env.ZEN_QUIZ_ATTEMPT_SECRET;
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) return process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (process.env.NODE_ENV !== 'production') return DEV_FALLBACK_SECRET;
  return null;
}

function sign(data: string, secret: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

export function createZenQuizAttemptToken(
  input: Omit<ZenQuizAttemptPayload, 'exp'> & { ttlMs?: number },
  options: { secret?: string; nowMs?: number } = {}
): string {
  const secret = resolveSecret(options.secret);
  if (!secret) {
    throw new Error('ZEN_QUIZ_ATTEMPT_SECRET belum dikonfigurasi');
  }
  const nowMs = options.nowMs ?? Date.now();
  const payload: ZenQuizAttemptPayload = {
    attemptId: input.attemptId,
    learnerId: input.learnerId,
    topicId: input.topicId ?? null,
    itemIds: input.itemIds,
    exp: nowMs + (input.ttlMs ?? DEFAULT_TTL_MS),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = sign(`${TOKEN_VERSION}.${encoded}`, secret);
  return `${TOKEN_VERSION}.${encoded}.${signature}`;
}

export function verifyZenQuizAttemptToken(
  token: unknown,
  options: { secret?: string; nowMs?: number } = {}
): ZenQuizAttemptPayload | null {
  if (typeof token !== 'string' || token.length === 0 || token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) return null;
  const secret = resolveSecret(options.secret);
  if (!secret) return null;

  const [, encoded, providedSignature] = parts;
  const expectedSignature = sign(`${TOKEN_VERSION}.${encoded}`, secret);
  const providedBuf = Buffer.from(providedSignature, 'utf8');
  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const candidate = parsed as Record<string, unknown>;

  if (
    typeof candidate.attemptId !== 'string' ||
    typeof candidate.learnerId !== 'string' ||
    !Array.isArray(candidate.itemIds) ||
    candidate.itemIds.length === 0 ||
    candidate.itemIds.length > 12 ||
    !candidate.itemIds.every((id) => typeof id === 'string' && id.length > 0) ||
    typeof candidate.exp !== 'number' ||
    !Number.isFinite(candidate.exp)
  ) {
    return null;
  }
  if (candidate.topicId !== null && typeof candidate.topicId !== 'string') return null;

  const nowMs = options.nowMs ?? Date.now();
  if (candidate.exp <= nowMs) return null;

  return {
    attemptId: candidate.attemptId,
    learnerId: candidate.learnerId,
    topicId: candidate.topicId,
    itemIds: candidate.itemIds as string[],
    exp: candidate.exp,
  };
}

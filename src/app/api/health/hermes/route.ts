// ============================================================
// /api/health/hermes
//
//   GET — 4-layer Hermes stack health (Docker / Hermes HTTP /
//   Atria / skills). Any authenticated account member.
//
// The endpoint always returns 200, even when a layer is down: it
// reports diagnosis, not an error. The Atria layer runs a tiny
// smoke-test run on every call (Hermes -> provider -> reply). Atria is
// a reasoning model, so expect up to ~60s of latency when the probe
// actually reaches inference (HERMES_PROVIDER_PROBE_TIMEOUT_MS).
// ============================================================

import { NextResponse } from 'next/server';

import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';
import { checkHermesStackHealth } from '@/lib/hermes-health';

export async function GET() {
  try {
    await getCurrentAccount();
  } catch (err) {
    return toErrorResponse(err);
  }

  const limited = checkRateLimit('hermes-health', RATE_LIMITS.hermesHealth);
  if (!limited.success) return rateLimitResponse(limited);

  const health = await checkHermesStackHealth();
  return NextResponse.json({ success: true, data: health });
}

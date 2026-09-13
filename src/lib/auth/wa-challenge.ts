import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export type ChallengeStatus = 'pending' | 'verified' | 'consumed' | 'expired' | 'cancelled';

export interface LoginChallengeRecord {
  id: string;
  auth_user_id: string;
  token_hash: string;
  status: ChallengeStatus;
  expires_at: string;
  verified_at: string | null;
  consumed_at: string | null;
  invalid_attempts: number;
  created_at: string;
}

export interface CreateChallengeOptions {
  /** TTL in minutes before the challenge expires. Default is 5 minutes per PRD §3.5. */
  ttlMinutes?: number;
  /** Destination WhatsApp bot phone number to pre-populate in wa.me deep link. */
  botPhoneNumber?: string;
}

export interface CreateChallengeResult {
  challengeId: string;
  /** Raw 256-bit entropy token (hex). Surfaced ONLY to generate QR/deep-link, NEVER stored in DB or logged. */
  rawToken: string;
  tokenHash: string;
  expiresAt: string;
  deepLinkUrl: string;
  qrPayload: string;
}

export interface VerifyChallengeResult {
  success: boolean;
  reason?: 'challenge_not_found' | 'challenge_expired' | 'challenge_already_used' | 'db_error';
  challenge?: LoginChallengeRecord;
  authUserId?: string;
  learnerId?: string;
}

/**
 * Generate a cryptographically secure 256-bit entropy random token (64 hex characters).
 */
export function generateChallengeToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Compute the SHA-256 hex digest of a raw challenge token.
 * Only this digest is persisted to database storage.
 */
export function hashChallengeToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}

/**
 * Extract a challenge token from an incoming WhatsApp message text.
 * Supports:
 *   - "AUTH <token>"
 *   - "auth <token>"
 *   - "/auth <token>"
 *   - Bare 64-character hex string
 */
export function parseChallengeTokenFromMessage(messageText: string): string | null {
  if (!messageText) return null;
  const trimmed = messageText.trim();

  // 1. Prefixed format: AUTH <token>, /auth <token>, #AUTH <token>, #AUTH_NOMADIC_HANDSHAKE_<token>
  const prefixMatch = trimmed.match(/^(?:#?AUTH(?:_NOMADIC_HANDSHAKE)?[_\s:]+|\/auth\s+)([a-f0-9]{64})$/i);
  if (prefixMatch) {
    return prefixMatch[1].toLowerCase();
  }

  // 2. Bare 64-character hex string
  if (/^[a-f0-9]{64}$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }

  return null;
}

/**
 * Create a new login challenge for a browser auth user session.
 * Stores ONLY the SHA-256 digest with status 'pending' and a 5-minute TTL.
 */
export async function createLoginChallenge(
  supabase: SupabaseClient,
  authUserId: string,
  options?: CreateChallengeOptions
): Promise<CreateChallengeResult> {
  if (!authUserId) {
    throw new Error('createLoginChallenge requires a valid authUserId');
  }

  const rawToken = generateChallengeToken();
  const tokenHash = hashChallengeToken(rawToken);
  const ttlMinutes = options?.ttlMinutes ?? 5;
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from('login_challenges')
    .insert({
      auth_user_id: authUserId,
      token_hash: tokenHash,
      status: 'pending',
      expires_at: expiresAt,
      invalid_attempts: 0,
    })
    .select('id')
    .single();

  if (error || !data) {
    throw new Error(`Failed to create login challenge: ${error?.message ?? 'Unknown database error'}`);
  }

  const rawPhone = options?.botPhoneNumber || process.env.META_WA_PHONE_NUMBER || process.env.META_WA_PHONE_NUMBER_ID || '';
  const cleanPhone = rawPhone.replace(/\D/g, '');
  const authCommand = `AUTH ${rawToken}`;
  const deepLinkUrl = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(authCommand)}`
    : '';

  return {
    challengeId: data.id,
    rawToken,
    tokenHash,
    expiresAt,
    deepLinkUrl,
    qrPayload: deepLinkUrl || authCommand,
  };
}

/**
 * Atomically verify and consume a login challenge token from WhatsApp.
 * Transitions status: 'pending' -> 'consumed', creates the 'learner_auth_links'
 * relationship, and emits a Realtime broadcast to unlock the waiting browser session.
 */
export async function verifyAndConsumeChallenge(
  supabase: SupabaseClient,
  rawToken: string,
  learnerId: string
): Promise<VerifyChallengeResult> {
  const tokenHash = hashChallengeToken(rawToken);

  // 1. Fetch challenge record by hash
  const { data: challenge, error } = await supabase
    .from('login_challenges')
    .select('*')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (error) {
    console.error('[wa-challenge] Error fetching challenge:', error);
    return { success: false, reason: 'db_error' };
  }

  if (!challenge) {
    return { success: false, reason: 'challenge_not_found' };
  }

  // 2. Check if already consumed, cancelled, or expired
  if (challenge.status !== 'pending') {
    return { success: false, reason: 'challenge_already_used', challenge };
  }

  const isExpired = new Date(challenge.expires_at).getTime() <= Date.now();
  if (isExpired) {
    // Mark as expired in DB
    await supabase
      .from('login_challenges')
      .update({ status: 'expired' })
      .eq('id', challenge.id)
      .eq('status', 'pending');

    return {
      success: false,
      reason: 'challenge_expired',
      challenge: { ...challenge, status: 'expired' },
    };
  }

  // 3. Atomically consume the challenge (concurrency guard: status must still be 'pending')
  const now = new Date().toISOString();
  const { data: consumedRecord, error: consumeError } = await supabase
    .from('login_challenges')
    .update({
      status: 'consumed',
      verified_at: now,
      consumed_at: now,
    })
    .eq('id', challenge.id)
    .eq('status', 'pending')
    .select('*')
    .maybeSingle();

  if (consumeError) {
    console.error('[wa-challenge] Error consuming challenge:', consumeError);
    return { success: false, reason: 'db_error' };
  }

  if (!consumedRecord) {
    // Concurrent consumption happened
    return { success: false, reason: 'challenge_already_used', challenge };
  }

  // 4. Link auth user to learner in learner_auth_links
  const { error: linkError } = await supabase
    .from('learner_auth_links')
    .upsert(
      {
        auth_user_id: challenge.auth_user_id,
        learner_id: learnerId,
        verified_at: now,
        revoked_at: null,
      },
      { onConflict: 'auth_user_id,learner_id' }
    );

  if (linkError) {
    console.error('[wa-challenge] Error linking learner_auth_links:', linkError);
    return { success: false, reason: 'db_error' };
  }

  // 5. Broadcast Supabase Realtime event to notify the waiting browser session
  try {
    const channel = supabase.channel(`login-challenge:${challenge.id}`);
    await channel.send({
      type: 'broadcast',
      event: 'challenge_verified',
      payload: {
        challengeId: challenge.id,
        authUserId: challenge.auth_user_id,
        learnerId,
        verifiedAt: now,
      },
    });
  } catch (rtErr) {
    // Realtime broadcast error should not fail the underlying auth linking
    console.warn('[wa-challenge] Realtime broadcast warning:', rtErr);
  }

  return {
    success: true,
    challenge: consumedRecord,
    authUserId: challenge.auth_user_id,
    learnerId,
  };
}

/**
 * Check the status of a login challenge (useful for browser polling fallback).
 */
export async function getChallengeStatus(
  supabase: SupabaseClient,
  challengeId: string
): Promise<{ status: ChallengeStatus; isExpired: boolean; challenge: LoginChallengeRecord | null }> {
  const { data: challenge, error } = await supabase
    .from('login_challenges')
    .select('*')
    .eq('id', challengeId)
    .maybeSingle();

  if (error || !challenge) {
    return { status: 'cancelled', isExpired: false, challenge: null };
  }

  const isExpired =
    challenge.status === 'pending' &&
    new Date(challenge.expires_at).getTime() <= Date.now();

  const finalStatus: ChallengeStatus = isExpired ? 'expired' : (challenge.status as ChallengeStatus);

  return {
    status: finalStatus,
    isExpired,
    challenge,
  };
}

export interface LearnerIdentityResult {
  learnerId: string;
  isNew: boolean;
}

export interface InboundAuthResult {
  handled: boolean;
  replyText?: string;
  authUserId?: string;
  learnerId?: string;
  reason?: string;
}

/**
 * Resolve or register a learner profile linked to a WhatsApp phone number.
 * Ensures the 'learners' and 'whatsapp_identities' tables stay in sync.
 */
export async function findOrCreateLearnerByPhone(
  supabase: SupabaseClient,
  phoneNumber: string,
  displayName?: string
): Promise<LearnerIdentityResult> {
  const cleanPhone = phoneNumber.replace(/\D/g, '');
  const waIdHash = crypto.createHash('sha256').update(cleanPhone).digest('hex');

  // 1. Check if identity already exists
  const { data: existingIdentity } = await supabase
    .from('whatsapp_identities')
    .select('learner_id')
    .eq('wa_id_hash', waIdHash)
    .maybeSingle();

  if (existingIdentity?.learner_id) {
    return { learnerId: existingIdentity.learner_id, isNew: false };
  }

  // 2. Create new learner record
  const { data: newLearner, error: learnerErr } = await supabase
    .from('learners')
    .insert({
      display_name: displayName || 'Pembelajar',
      locale: 'id-ID',
      timezone: 'Asia/Jakarta',
      persona_mode: 'sokratis',
      scheduler_mode: 'hybrid',
    })
    .select('id')
    .single();

  if (learnerErr || !newLearner) {
    throw new Error(`Failed to create learner profile: ${learnerErr?.message ?? 'Unknown error'}`);
  }

  // 3. Register WhatsApp identity
  const { error: idErr } = await supabase
    .from('whatsapp_identities')
    .insert({
      learner_id: newLearner.id,
      wa_id_hash: waIdHash,
      phone_number: cleanPhone,
    });

  if (idErr) {
    console.warn('[wa-challenge] Warning inserting whatsapp_identities:', idErr);
  }

  return { learnerId: newLearner.id, isNew: true };
}

/**
 * High-level handler for inbound WhatsApp messages that may contain a login challenge.
 * Intercepts "AUTH <token>" commands and executes the atomic verification workflow.
 */
export async function handleInboundAuthChallenge(
  supabase: SupabaseClient,
  senderPhone: string,
  messageText: string,
  senderName?: string
): Promise<InboundAuthResult> {
  const rawToken = parseChallengeTokenFromMessage(messageText);
  if (!rawToken) {
    return { handled: false };
  }

  try {
    // 1. Resolve or create learner profile
    const { learnerId } = await findOrCreateLearnerByPhone(
      supabase,
      senderPhone,
      senderName
    );

    // 2. Verify and consume the challenge
    const result = await verifyAndConsumeChallenge(supabase, rawToken, learnerId);

    if (result.success) {
      return {
        handled: true,
        replyText:
          '✅ *Login Berhasil!*\n\n' +
          'Sesi browser Anda telah terverifikasi dan terhubung ke akun Nomadic Compass.\n\n' +
          'Selamat datang di *The Horizon* Command Center! 🧭✨',
        authUserId: result.authUserId,
        learnerId: result.learnerId,
      };
    }

    if (result.reason === 'challenge_expired') {
      return {
        handled: true,
        reason: 'challenge_expired',
        replyText:
          '⏱️ *Kode Login Kedaluwarsa*\n\n' +
          'Kode autentikasi ini telah melewati batas waktu 5 menit.\n\n' +
          'Silakan refresh browser Anda untuk mendapatkan kode QR / tautan login baru.',
      };
    }

    if (result.reason === 'challenge_already_used') {
      return {
        handled: true,
        reason: 'challenge_already_used',
        replyText:
          '⚠️ *Kode Login Sudah Digunakan*\n\n' +
          'Kode autentikasi ini sudah pernah digunakan sebelumnya.\n\n' +
          'Jika Anda ingin masuk kembali, silakan buka halaman login di browser untuk mendapatkan kode baru.',
      };
    }

    return {
      handled: true,
      reason: 'challenge_not_found',
      replyText:
        '❌ *Kode Login Tidak Dikenali*\n\n' +
        'Pastikan Anda mengirim kode autentikasi resmi dari halaman login The Horizon.',
    };
  } catch (err) {
    console.error('[wa-challenge] Error handling inbound auth challenge:', err);
    return {
      handled: true,
      reason: 'server_error',
      replyText:
        '❌ *Gangguan Sistem*\n\n' +
        'Terjadi kendala saat memproses verifikasi login. Silakan coba kembali beberapa saat lagi.',
    };
  }
}


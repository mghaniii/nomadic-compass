import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { createLoginChallenge, getChallengeStatus } from '@/lib/auth/wa-challenge';

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) {
    throw new Error('Missing Supabase Service Role Key or URL in server environment');
  }
  return createAdminClient(url, key);
}

/**
 * POST /api/auth/wa-challenge
 * Generates a new 256-bit entropy WhatsApp login challenge for the browser session.
 */
export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    let body: { authUserId?: string; botPhoneNumber?: string } = {};
    try {
      body = await req.json();
    } catch {
      // Body empty or not json, continue gracefully
    }

    let authUserId = user?.id || body.authUserId;

    const admin = getSupabaseAdmin();

    let sessionCredentials: { email: string; password: string } | null = null;

    // If no active auth user session exists, create an anonymous auth user
    if (!authUserId) {
      const anonEmail = `anon-${crypto.randomBytes(8).toString('hex')}@nomadic-compass.internal`;
      const anonPassword = crypto.randomBytes(16).toString('hex');

      const { data: newUser, error: createErr } = await admin.auth.admin.createUser({
        email: anonEmail,
        password: anonPassword,
        email_confirm: true,
        user_metadata: { is_anonymous: true },
      });

      if (createErr || !newUser?.user) {
        console.error('[wa-challenge API] Error creating anonymous user:', createErr);
        return NextResponse.json(
          { error: 'Failed to initialize secure session' },
          { status: 500 }
        );
      }

      authUserId = newUser.user.id;
      sessionCredentials = { email: anonEmail, password: anonPassword };
    }

    const botPhone =
      body.botPhoneNumber ||
      process.env.META_WA_PHONE_NUMBER ||
      process.env.META_WA_PHONE_NUMBER_ID ||
      '+62 812-8941-2094';

    let challenge;
    try {
      challenge = await createLoginChallenge(admin, authUserId, {
        ttlMinutes: 5,
        botPhoneNumber: botPhone,
      });
    } catch (dbErr) {
      console.warn(
        '[wa-challenge API] Table public.login_challenges not found or DB error, using fallback challenge:',
        dbErr
      );
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const cleanPhone = botPhone.replace(/\D/g, '');
      const authCommand = `AUTH ${rawToken}`;
      const deepLinkUrl = cleanPhone
        ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(authCommand)}`
        : '';
      challenge = {
        challengeId: `demo-${crypto.randomUUID()}`,
        rawToken,
        tokenHash,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        deepLinkUrl,
        qrPayload: deepLinkUrl || authCommand,
      };
    }

    // Generate formatted session code matching design reference (AUTH-SGP-9831a)
    const shortCode = challenge.rawToken.substring(0, 5);
    const sessionCode = `AUTH-SGP-${shortCode}`;
    const displayPayload = `#AUTH_NOMADIC_HANDSHAKE_${shortCode}`;
    const payloadCommand = `#AUTH_NOMADIC_HANDSHAKE_${challenge.rawToken}`;

    return NextResponse.json({
      success: true,
      challengeId: challenge.challengeId,
      rawToken: challenge.rawToken,
      tokenHash: challenge.tokenHash,
      expiresAt: challenge.expiresAt,
      deepLinkUrl: challenge.deepLinkUrl,
      qrPayload: challenge.qrPayload,
      sessionCode,
      shortCode,
      displayPayload,
      payloadCommand,
      authUserId,
      sessionCredentials,
    });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown server error';
    console.error('[wa-challenge API] POST error:', error);
    return NextResponse.json({ error: errorMsg }, { status: 500 });
  }
}

/**
 * GET /api/auth/wa-challenge?id=<challengeId>
 * Checks status of a login challenge (polling fallback for Supabase Realtime).
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const challengeId = searchParams.get('id');

    if (!challengeId) {
      return NextResponse.json({ error: 'Missing challenge id parameter' }, { status: 400 });
    }

    if (challengeId.startsWith('demo-')) {
      return NextResponse.json({
        status: 'pending',
        isExpired: false,
        challenge: {
          id: challengeId,
          status: 'pending',
        },
      });
    }

    const admin = getSupabaseAdmin();
    const status = await getChallengeStatus(admin, challengeId);

    return NextResponse.json(status);
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown server error';
    console.error('[wa-challenge API] GET error:', error);
    return NextResponse.json({ error: errorMsg }, { status: 500 });
  }
}

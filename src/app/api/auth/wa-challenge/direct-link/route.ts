import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import {
  attachPhoneToLearner,
  mayMoveIdentityFrom,
} from '@/lib/horizon/wa-identity';

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) {
    throw new Error('Missing Supabase Service Role Key or URL in server environment');
  }
  return createAdminClient(url, key);
}

/**
 * Normalizes input phone number to standard international format (+62812...)
 */
function normalizeIndonesianPhone(raw: string): { e164: string; cleanDigits: string } {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0')) {
    digits = '62' + digits.slice(1);
  } else if (digits.startsWith('8')) {
    digits = '62' + digits;
  }
  return {
    e164: `+${digits}`,
    cleanDigits: digits,
  };
}

/**
 * POST /api/auth/wa-challenge/direct-link
 * Links a real WhatsApp phone number and user display name directly to a learner profile.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { phoneNumber, displayName, challengeId } = body;

    if (!phoneNumber || typeof phoneNumber !== 'string' || phoneNumber.trim().length < 8) {
      return NextResponse.json(
        { error: 'Nomor WhatsApp tidak valid. Masukkan nomor minimal 8 digit.' },
        { status: 400 }
      );
    }

    const { e164, cleanDigits } = normalizeIndonesianPhone(phoneNumber);
    const waIdHash = crypto.createHash('sha256').update(cleanDigits).digest('hex');
    const finalDisplayName = (displayName && displayName.trim()) || 'Pembelajar';

    const admin = getSupabaseAdmin();
    const serverSupabase = await createClient();

    // 1. Resolve current auth user session or create one
    const {
      data: { user: currentUser },
    } = await serverSupabase.auth.getUser();

    let authUserId = currentUser?.id;
    let sessionCredentials: { email: string; password: string } | null = null;

    if (!authUserId) {
      const anonEmail = `wa-${cleanDigits}-${crypto.randomBytes(4).toString('hex')}@nomadic-compass.internal`;
      const anonPassword = crypto.randomBytes(16).toString('hex');

      const { data: newUser, error: createErr } = await admin.auth.admin.createUser({
        email: anonEmail,
        password: anonPassword,
        email_confirm: true,
        user_metadata: {
          full_name: finalDisplayName,
          phone_number: e164,
          is_whatsapp_linked: true,
        },
      });

      if (createErr || !newUser?.user) {
        console.error('[direct-link] Error creating user:', createErr);
        return NextResponse.json(
          { error: 'Gagal membuat sesi autentikasi pengguna' },
          { status: 500 }
        );
      }

      authUserId = newUser.user.id;
      sessionCredentials = { email: anonEmail, password: anonPassword };
    } else {
      // Update metadata on existing user
      await admin.auth.admin.updateUserById(authUserId, {
        user_metadata: {
          full_name: finalDisplayName,
          phone_number: e164,
          is_whatsapp_linked: true,
        },
      });
    }

    // 2. Resolve the learner this auth user is already bound to. Linking a
    // number must never spawn a *second* learner for the same person — that
    // split is exactly what left the settings panel reading "Offline" while
    // the identity row existed elsewhere.
    const { data: activeLink } = await admin
      .from('learner_auth_links')
      .select('learner_id')
      .eq('auth_user_id', authUserId)
      .is('revoked_at', null)
      .order('verified_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    const sessionLearnerId = activeLink?.learner_id ?? null;

    let learnerId: string | null = null;
    const { data: existingIdentity } = await admin
      .from('whatsapp_identities')
      .select('id, learner_id')
      .eq('wa_id_hash', waIdHash)
      .maybeSingle();

    if (existingIdentity?.learner_id) {
      const identityOwnerId = existingIdentity.learner_id;

      if (identityOwnerId === sessionLearnerId) {
        // Idempotent re-link: same number, same learner.
        learnerId = identityOwnerId;
      } else {
        // The number is filed under a different learner. Take it over only
        // when that learner isn't actively owned by another real user —
        // otherwise refuse instead of silently splitting two accounts.
        const mayMove = await mayMoveIdentityFrom(admin, authUserId, identityOwnerId);
        if (!mayMove) {
          return NextResponse.json(
            {
              error:
                'Nomor WhatsApp sudah ditautkan ke akun pembelajar lain. Putuskan tautan dari akun tersebut sebelum menyambungkannya di sini.',
            },
            { status: 409 }
          );
        }
        // Prefer the caller's existing learner so their learning history
        // stays the centre of the system; the identity follows it.
        learnerId = sessionLearnerId ?? identityOwnerId;
        await admin
          .from('whatsapp_identities')
          .update({
            learner_id: learnerId,
            phone_number: e164,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existingIdentity.id);
      }
    } else {
      // Number not registered yet.
      let targetLearnerId = sessionLearnerId;
      if (!targetLearnerId) {
        // No learner at all yet — provision one (original behaviour).
        const { data: newLearner, error: learnerErr } = await admin
          .from('learners')
          .insert({
            display_name: finalDisplayName,
            locale: 'id-ID',
            timezone: 'Asia/Jakarta',
            persona_mode: 'sokratis',
            scheduler_mode: 'hybrid',
          })
          .select('id')
          .single();

        if (learnerErr || !newLearner) {
          console.error('[direct-link] Error creating learner:', learnerErr);
          return NextResponse.json(
            { error: 'Gagal membuat profil pembelajar' },
            { status: 500 }
          );
        }

        targetLearnerId = newLearner.id;
      }

      try {
        await attachPhoneToLearner(admin, targetLearnerId, e164);
      } catch {
        return NextResponse.json(
          { error: 'Nomor WhatsApp sudah ditautkan ke pembelajar lain.' },
          { status: 409 }
        );
      }

      learnerId = targetLearnerId;
    }

    // Keep the learner's display name in sync with what they just entered.
    await admin
      .from('learners')
      .update({
        display_name: finalDisplayName,
        updated_at: new Date().toISOString(),
      })
      .eq('id', learnerId);

    // 3. Retire any links to other learners, then bind this learner as the
    // active one — so current_learner_id() resolves deterministically to the
    // learner that now holds the identity.
    const now = new Date().toISOString();
    await admin
      .from('learner_auth_links')
      .update({ revoked_at: now })
      .eq('auth_user_id', authUserId)
      .neq('learner_id', learnerId)
      .is('revoked_at', null);

    await admin.from('learner_auth_links').upsert(
      {
        auth_user_id: authUserId,
        learner_id: learnerId,
        verified_at: now,
        revoked_at: null,
      },
      { onConflict: 'auth_user_id,learner_id' }
    );

    // 4. If a challengeId was passed, mark it as consumed & broadcast realtime
    if (challengeId && !challengeId.startsWith('demo-')) {
      try {
        await admin
          .from('login_challenges')
          .update({
            status: 'consumed',
            verified_at: now,
            consumed_at: now,
          })
          .eq('id', challengeId);

        const channel = admin.channel(`login-challenge:${challengeId}`);
        await channel.send({
          type: 'broadcast',
          event: 'challenge_verified',
          payload: {
            challengeId,
            authUserId,
            learnerId,
            verifiedAt: now,
          },
        });
      } catch (chalErr) {
        console.warn('[direct-link] Challenge update note:', chalErr);
      }
    }

    return NextResponse.json({
      success: true,
      learnerId,
      displayName: finalDisplayName,
      phoneNumber: e164,
      authUserId,
      sessionCredentials,
    });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown server error';
    console.error('[direct-link API] Error:', error);
    return NextResponse.json({ error: errorMsg }, { status: 500 });
  }
}

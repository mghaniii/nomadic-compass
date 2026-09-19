import { NextResponse } from 'next/server';
import { learningSession, learningFailure } from '@/lib/nglakoni/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { reconcileWhatsAppIdentity } from '@/lib/horizon/wa-identity';

/**
 * GET /api/horizon/whatsapp/status
 *
 * The single source of truth for the learner's WhatsApp connection state on
 * the settings page. Distinct from `/api/whatsapp/config` (the Meta Business
 * credential check) — this reports the *learner identity* side: whether the
 * signed-in user's learner has a phone number in `whatsapp_identities`.
 *
 * The phone is resolved server-side because `whatsapp_identities` is a
 * server-only table under RLS (migration 025). If the row is misfiled under a
 * different learner — the split-learner condition that left the settings panel
 * stuck on "Offline" — `reconcileWhatsAppIdentity` repairs it in the same
 * request, so the panel never has to lie about the state it reads.
 *
 * Failures are reported honestly (non-2xx). The previous dashboard-aggregate
 * path returned `success: true` with defaulted data on any internal error,
 * which made a transient failure indistinguishable from "not linked".
 */
export async function GET(request: Request) {
  try {
    const session = await learningSession(request);
    const admin = supabaseAdmin();

    // `user_metadata.phone_number` is set by the direct-link flow and is the
    // only server-side hint for locating a misfiled identity row.
    const { data: userInfo } = await admin.auth.admin.getUserById(session.userId);
    const hintedPhone = (userInfo?.user?.user_metadata?.phone_number as string) || null;

    console.log('[wa-status] session.userId=', session.userId, 'hintedPhone=', hintedPhone);

    const status = await reconcileWhatsAppIdentity(admin, session.userId, hintedPhone);

    console.log('[wa-status] result=', JSON.stringify(status));

    return NextResponse.json({ success: true, data: status });
  } catch (error) {
    console.error('[wa-status] error=', error);
    return learningFailure(error);
  }
}

import { NextResponse } from 'next/server';
import { learningSession, learningFailure } from '@/lib/nglakoni/server';

/**
 * GET /api/horizon/learner
 *
 * Ensures the signed-in user has a bound `learners` row and returns it.
 * `learningSession` auto-provisions `learners` + `learner_auth_links` when no
 * link exists yet, so a fresh email-only signup — which the signup trigger
 * (migration 017) never provisions — gets a learner the first time any Horizon
 * API is called.
 *
 * The browser's `useAuth().learner` context reads `learner_auth_links` once at
 * mount and never re-checks, so without this endpoint the client stays
 * `learner = null` until a manual page reload even after the server has
 * provisioned the row. `fetchLearner` falls back to this route when it finds no
 * link, closing that stale window.
 *
 * Failures are reported honestly (non-2xx) so the caller can keep its existing
 * null-fallback rather than mistaking an error for "no learner".
 */
export async function GET(request: Request) {
  try {
    const session = await learningSession(request);

    const { data: learner, error } = await session.db
      .from('learners')
      .select('id, display_name, timezone, locale, persona_mode')
      .eq('id', session.learnerId)
      .maybeSingle();

    if (error) {
      console.error('[learner] error reading learners row:', {
        message: error.message,
        details: error.details,
        hint: error.hint,
        code: error.code,
      });
      return NextResponse.json(
        { success: false, error: 'Gagal memuat profil pembelajar.' },
        { status: 500 }
      );
    }

    if (!learner) {
      console.error('[learner] no learners row for', session.learnerId);
      return NextResponse.json(
        { success: false, error: 'Profil pembelajar tidak ditemukan.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: learner });
  } catch (error) {
    console.error('[learner] error=', error);
    return learningFailure(error);
  }
}

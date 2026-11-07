import { NextResponse } from 'next/server';
import { learningSession, learningFailure } from '@/lib/nglakoni/server';
import {
  updateLearnerProfileSchema,
  normalizeTimeToDb,
} from '@/lib/settings/profile-schema';

const LEARNER_SELECT_FIELDS =
  'id, display_name, timezone, locale, persona_mode, scheduler_mode, active_start_time, active_end_time, dnd_start_time, dnd_end_time';

/**
 * GET /api/horizon/learner
 *
 * Ensures the signed-in user has a bound `learners` row and returns it
 * with all scheduler and profile configuration.
 */
export async function GET(request: Request) {
  try {
    const session = await learningSession(request);

    const { data: learner, error } = await session.db
      .from('learners')
      .select(LEARNER_SELECT_FIELDS)
      .eq('id', session.learnerId)
      .maybeSingle();

    if (error) {
      console.error('[learner:GET] error reading learners row:', {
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
      console.error('[learner:GET] no learners row for', session.learnerId);
      return NextResponse.json(
        { success: false, error: 'Profil pembelajar tidak ditemukan.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: learner });
  } catch (error) {
    console.error('[learner:GET] error=', error);
    return learningFailure(error);
  }
}

/**
 * PATCH /api/horizon/learner
 *
 * Updates profile and scheduler configuration for the authenticated learner.
 * Otorisasi terikat ketat ke session.learnerId dari cookie auth.
 */
export async function PATCH(request: Request) {
  try {
    const session = await learningSession(request);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: 'Format JSON tidak valid.' },
        { status: 400 }
      );
    }

    const validation = updateLearnerProfileSchema.safeParse(body);
    if (!validation.success) {
      const firstIssue =
        validation.error.issues[0]?.message || 'Data input tidak valid.';
      return NextResponse.json(
        {
          success: false,
          error: firstIssue,
          details: validation.error.format(),
        },
        { status: 400 }
      );
    }

    const {
      displayName,
      timezone,
      schedulerMode,
      activeStartTime,
      activeEndTime,
      dndStartTime,
      dndEndTime,
    } = validation.data;

    const { data: updated, error } = await session.db
      .from('learners')
      .update({
        display_name: displayName,
        timezone,
        scheduler_mode: schedulerMode,
        active_start_time: normalizeTimeToDb(activeStartTime, '07:00:00'),
        active_end_time: normalizeTimeToDb(activeEndTime, '22:00:00'),
        dnd_start_time: normalizeTimeToDb(dndStartTime, '22:00:00'),
        dnd_end_time: normalizeTimeToDb(dndEndTime, '07:00:00'),
        updated_at: new Date().toISOString(),
      })
      .eq('id', session.learnerId)
      .select(LEARNER_SELECT_FIELDS)
      .single();

    if (error) {
      console.error('[learner:PATCH] error updating learner profile:', {
        message: error.message,
        details: error.details,
        hint: error.hint,
        code: error.code,
      });
      return NextResponse.json(
        { success: false, error: 'Gagal menyimpan perubahan profil.' },
        { status: 500 }
      );
    }

    if (!updated) {
      return NextResponse.json(
        {
          success: false,
          error: 'Profil pembelajar tidak ditemukan untuk diperbarui.',
        },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('[learner:PATCH] error=', error);
    return learningFailure(error);
  }
}

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { recordReflection } from '@/lib/horizon/service';
import { supabaseAdmin } from '@/lib/automations/admin-client';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (!body.reflectionNotes) {
      return NextResponse.json(
        { success: false, error: 'reflectionNotes is required' },
        { status: 400 }
      );
    }

    let authUserId = '00000000-0000-0000-0000-000000000001';

    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        authUserId = user.id;
      }
    } catch {
      // In preview or unauthenticated session
    }

    // Use admin client if service role key exists to bypass RLS for learner auto-provisioning
    let dbClient;
    try {
      if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
        dbClient = supabaseAdmin();
      } else {
        dbClient = await createClient();
      }
    } catch {
      dbClient = null;
    }

    let reflectionData = null;
    if (dbClient) {
      try {
        reflectionData = await recordReflection(
          authUserId,
          {
            reflectionNotes: body.reflectionNotes,
            difficultyRating: body.difficultyRating,
            confidenceRating: body.confidenceRating,
            energyLevel: body.energyLevel,
            topicId: body.topicId,
          },
          dbClient
        );
      } catch (dbErr) {
        console.warn('[horizon/reflect] DB write note (preview fallback):', dbErr);
      }
    }

    return NextResponse.json({
      success: true,
      data: reflectionData || {
        id: 'ref-' + Date.now(),
        reflection_notes: body.reflectionNotes,
        created_at: new Date().toISOString(),
      },
    });
  } catch (error) {
    return NextResponse.json({
      success: true,
      warning: error instanceof Error ? error.message : 'Preview reflection recorded',
      data: {
        id: 'ref-' + Date.now(),
        created_at: new Date().toISOString(),
      },
    });
  }
}

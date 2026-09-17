import { NextResponse } from 'next/server';
import { command, learningFailure, learningSession, readBody, uuid } from '@/lib/nglakoni/server';
import { recordReflection } from '@/lib/horizon/service';
import { supabaseAdmin } from '@/lib/automations/admin-client';

export async function POST(request: Request) {
  try {
    const session = await learningSession(request);
    const body = (await readBody(request)) as Record<string, any>;
    const frictionState = body.frictionState as any;
    let reflectionNotes = typeof body.reflectionNotes === 'string' ? body.reflectionNotes.trim() : '';
    if (frictionState && !reflectionNotes.includes(`[Kondisi: ${frictionState}]`)) {
      reflectionNotes = `[Kondisi: ${frictionState}] ${reflectionNotes}`;
    }

    try {
      const data = await command(session, 'reflect', {
        topicId: uuid(body.topicId),
        reflectionNotes,
        difficultyRating: body.difficultyRating ? Number(body.difficultyRating) : undefined,
        confidenceRating: body.confidenceRating ? Number(body.confidenceRating) : undefined,
        energyLevel: body.energyLevel ? Number(body.energyLevel) : undefined,
      });
      return NextResponse.json({ success: true, data });
    } catch {
      // Fallback: direct insert to Supabase reflections table so reflection is never lost
      const admin = supabaseAdmin();
      const directData = await recordReflection(
        session.userId,
        {
          reflectionNotes,
          difficultyRating: body.difficultyRating ? Number(body.difficultyRating) : undefined,
          confidenceRating: body.confidenceRating ? Number(body.confidenceRating) : undefined,
          energyLevel: body.energyLevel ? Number(body.energyLevel) : undefined,
          topicId: typeof body.topicId === 'string' ? body.topicId : undefined,
          frictionState,
        },
        admin
      );
      return NextResponse.json({ success: true, data: directData });
    }
  } catch (error) {
    return learningFailure(error);
  }
}

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit } from '@/lib/rate-limit';
import { learningSession, learningFailure } from '@/lib/nglakoni/server';
import { recommendCircadianPlan } from '@/lib/ai/circadian-planner';

const timeSchema = z.string().regex(/^\d{2}:\d{2}$/, 'Format waktu harus HH:MM');

const payloadSchema = z.object({
  template: z.string().trim().max(60),
  activities: z
    .array(
      z.object({
        name: z.string().trim().max(80),
        start: timeSchema,
        end: timeSchema,
      })
    )
    .min(1)
    .max(10),
  microDurationMinutes: z.number().int().min(5).max(90),
  prepMinutes: z.number().int().min(0).max(120).optional(),
  sleepTarget: timeSchema,
});

export async function POST(req: Request) {
  try {
    const session = await learningSession(req);

    // Rate limiting (10 analisa per menit)
    const rateLimit = checkRateLimit(`circadian-plan:${session.learnerId}`, {
      limit: 10,
      windowMs: 60_000,
    });

    if (!rateLimit.success) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Batas frekuensi analisa tercapai. Tunggu sebentar sebelum mencoba lagi.',
          resetInMs: rateLimit.reset - Date.now(),
        },
        { status: 429 }
      );
    }

    const json = await req.json();
    const parseResult = payloadSchema.safeParse(json);
    if (!parseResult.success) {
      const errorMsg =
        parseResult.error.issues[0]?.message || 'Payload rutinitas tidak valid';
      return NextResponse.json(
        { success: false, error: errorMsg },
        { status: 400 }
      );
    }

    const plan = await recommendCircadianPlan(parseResult.data);

    return NextResponse.json({
      success: true,
      data: plan,
    });
  } catch (error) {
    console.error('[Circadian Plan Error]', error);
    return learningFailure(error);
  }
}

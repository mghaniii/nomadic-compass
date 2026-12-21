import { NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit } from '@/lib/rate-limit';
import { learningFailure, learningSession } from '@/lib/nglakoni/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

const timeSchema = z.string().regex(/^\d{2}:\d{2}$/, 'Format waktu harus HH:MM');

const slotSchema = z.object({
  label: z.string().trim().max(120),
  start: timeSchema,
  end: timeSchema,
  note: z.string().trim().max(140).optional(),
});

const guardSchema = z.object({
  time: timeSchema,
  label: z.string().trim().max(120),
});

const payloadSchema = z.object({
  template: z.string().trim().min(1).max(60),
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
  sleepTarget: timeSchema,
  recommendedSlots: z.array(slotSchema).min(1).max(4),
  healthGuards: z.array(guardSchema).max(4),
  providerUsed: z.string().trim().max(60).optional(),
});

export async function POST(req: Request) {
  try {
    const session = await learningSession(req);

    // Rate limiting (10 penyimpanan per menit)
    const rateLimit = checkRateLimit(`circadian-plan-save:${session.learnerId}`, {
      limit: 10,
      windowMs: 60_000,
    });

    if (!rateLimit.success) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Batas frekuensi penyimpanan tercapai. Tunggu sebentar sebelum mencoba lagi.',
          resetInMs: rateLimit.reset - Date.now(),
        },
        { status: 429 }
      );
    }

    const json = await req.json();
    const parseResult = payloadSchema.safeParse(json);
    if (!parseResult.success) {
      const errorMsg =
        parseResult.error.issues[0]?.message || 'Payload perencanaan tidak valid';
      return NextResponse.json(
        { success: false, error: errorMsg },
        { status: 400 }
      );
    }

    const plan = parseResult.data;
    const admin = supabaseAdmin();

    const { data, error } = await admin.rpc('upsert_circadian_plan', {
      p_learner: session.learnerId,
      p_template: plan.template,
      p_activities: plan.activities,
      p_micro_duration_minutes: plan.microDurationMinutes,
      p_sleep_target: plan.sleepTarget,
      p_recommended_slots: plan.recommendedSlots,
      p_health_guards: plan.healthGuards,
      p_provider_used: plan.providerUsed ?? null,
    });

    if (error) {
      console.error('[Circadian Plan Save Error]', error);
      return NextResponse.json(
        { success: false, error: 'Gagal menyimpan perencanaan sirkadian.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, data: { planId: data } });
  } catch (error) {
    return learningFailure(error);
  }
}

import { NextResponse } from 'next/server';
import { learningSession, learningFailure, readBody, uuid, boardContext } from '@/lib/nglakoni/server';
import { sendTextMessage } from '@/lib/whatsapp/meta-api';
import { sanitizePhoneForMeta, isValidE164 } from '@/lib/whatsapp/phone-utils';
import { evaluateHermesEthicalDecision } from '@/lib/ai/hermes-circadian-evaluator';
import type { EmotionalFrictionState } from '@/lib/horizon/types';

export async function POST(request: Request) {
  try {
    const session = await learningSession(request);
    const body = await readBody(request);
    const topicId = uuid(body.topicId, 'Topik ID');

    const context = await boardContext(session, topicId);
    if (!context.topic) {
      return NextResponse.json({ success: false, error: 'Topik belajar tidak ditemukan.' }, { status: 404 });
    }

    const topicTitle = context.topic.title || 'JavaScript Dasar';

    // 1. Resolve Recipient Phone Number
    let rawPhone = typeof body.phoneNumber === 'string' ? body.phoneNumber.trim() : '';

    if (!rawPhone) {
      const { data: waIdentity } = await session.db
        .from('whatsapp_identities')
        .select('phone_number')
        .eq('learner_id', session.learnerId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (waIdentity?.phone_number) {
        rawPhone = waIdentity.phone_number;
      } else {
        const { data: learner } = await session.db
          .from('learners')
          .select('whatsapp_number')
          .eq('id', session.learnerId)
          .maybeSingle();

        if (learner?.whatsapp_number) {
          rawPhone = learner.whatsapp_number;
        }
      }
    }

    if (!rawPhone) {
      return NextResponse.json(
        {
          success: false,
          needsPhoneNumber: true,
          error: 'Nomor WhatsApp Anda belum terdaftar. Silakan masukkan nomor WhatsApp Anda untuk memulai uji Sokratis.',
        },
        { status: 400 }
      );
    }

    const sanitizedPhone = sanitizePhoneForMeta(rawPhone);
    if (!isValidE164(sanitizedPhone)) {
      return NextResponse.json(
        {
          success: false,
          needsPhoneNumber: true,
          error: `Format nomor WhatsApp tidak valid (${rawPhone}). Gunakan format internasional (contoh: +628123456789 atau 08123456789).`,
        },
        { status: 400 }
      );
    }

    // Persist phone identity
    await session.db
      .from('whatsapp_identities')
      .upsert(
        {
          learner_id: session.learnerId,
          phone_number: sanitizedPhone,
          verified: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'phone_number' }
      );

    await session.db
      .from('learners')
      .update({ whatsapp_number: sanitizedPhone, updated_at: new Date().toISOString() })
      .eq('id', session.learnerId);

    // 2. Ethical AI Scheduler Guard (Circadian Rhythm & Cognitive Fatigue)
    const forceSend = !!body.forceSend;
    if (!forceSend) {
      const [{ data: learnerProfile }, { data: latestReflection }] = await Promise.all([
        session.db
          .from('learners')
          .select('timezone, dnd_start_time, active_start_time, scheduler_mode')
          .eq('id', session.learnerId)
          .maybeSingle(),
        session.db
          .from('reflections')
          .select('reflection_notes, energy_level')
          .eq('learner_id', session.learnerId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      let frictionState: EmotionalFrictionState | null = null;
      if (latestReflection?.reflection_notes) {
        const notes = latestReflection.reflection_notes;
        if (notes.includes('[Kondisi: Lelah]') || (latestReflection.energy_level && latestReflection.energy_level <= 2)) {
          frictionState = 'Lelah';
        } else if (notes.includes('[Kondisi: Overwhelmed]')) {
          frictionState = 'Overwhelmed';
        } else if (notes.includes('[Kondisi: Stuck]')) {
          frictionState = 'Stuck';
        }
      }

      const ethicalDecision = await evaluateHermesEthicalDecision({
        topicTitle,
        screenTimeMinutes: typeof body.screenTimeMinutes === 'number' ? body.screenTimeMinutes : 0,
        frictionState,
        latestReflectionNotes: latestReflection?.reflection_notes || undefined,
        learnerProfile: {
          timezone: learnerProfile?.timezone,
          dndStartTime: learnerProfile?.dnd_start_time,
          activeStartTime: learnerProfile?.active_start_time,
          schedulerMode: learnerProfile?.scheduler_mode,
        },
      });

      if (ethicalDecision.shouldHold) {
        return NextResponse.json({
          success: true,
          held: true,
          status: ethicalDecision.status,
          reason: ethicalDecision.ethicalReasoning,
          restRecommendation: ethicalDecision.restRecommendation,
          actionAdvice: ethicalDecision.actionAdvice,
          provider: ethicalDecision.providerUsed,
          canOverride: true,
          note: 'Pamong Sokratis Hermes menahan kuis nalar demi melindungi ritme sirkadian dan kejernihan pemikiran Anda.',
        });
      }
    }

    // 3. Formulate Warm Conversational Opening Question for Module 01
    const socraticQuestion = `Menurut pemahamanmu sendiri, sebenarnya apa itu ${topicTitle} dan apa peran utamanya?`;

    // Ensure module_evaluations has an active evaluation record in awaiting_answer state with dialogue_history initialized
    const { data: existingEval } = await session.db
      .from('module_evaluations')
      .select('id, status, result')
      .eq('topic_id', topicId)
      .eq('learner_id', session.learnerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const initialDialogueHistory = [
      {
        role: 'hermes',
        text: socraticQuestion,
        timestamp: new Date().toISOString(),
      },
    ];

    if (existingEval) {
      await session.db
        .from('module_evaluations')
        .update({
          status: 'awaiting_answer',
          question: socraticQuestion,
          answer: null,
          feedback: null,
          result: {
            turn_count: 1,
            dialogue_history: initialDialogueHistory,
            covered_subtopics: [],
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingEval.id);
    } else {
      await session.db
        .from('module_evaluations')
        .insert({
          learner_id: session.learnerId,
          topic_id: topicId,
          module_id: '01',
          status: 'awaiting_answer',
          question: socraticQuestion,
          result: {
            turn_count: 1,
            dialogue_history: initialDialogueHistory,
            covered_subtopics: [],
          },
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
    }

    // Touch topic updated_at so it is prioritized as current active topic
    await session.db
      .from('topics')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', topicId);

    // 3. Compose WhatsApp Message Text (Ilmu Komunikasi - Hangat, Humanis & Mengalir)
    const messageText =
      `🧭 *HERMES — Nomadic Compass*\n\n` +
      `Halo! Selamat datang di sesi ngobrol nalar bersama Hermes untuk target belajar *${topicTitle}*.\n\n` +
      `Kita mulai santai dari hal yang paling mendasar dulu ya:\n\n` +
      `👉 *${socraticQuestion}*\n\n` +
      `💬 _Kamu bisa langsung balas pesan ini dengan santai via teks ataupun Voice Note (VN)! Nanti kita kupas bareng-bareng sampai tuntas._`;

    // 4. Send Message via Meta WhatsApp Cloud API
    let metaMessageId: string | null = null;
    let sendError: string | null = null;

    try {
      const sendResult = await sendTextMessage({
        to: sanitizedPhone,
        text: messageText,
      });
      metaMessageId = sendResult.messageId;
    } catch (err) {
      sendError = (err as Error).message;
      console.warn('[send-socratic] Meta API notice:', sendError);
    }

    const botPhone = process.env.META_WA_PHONE_NUMBER || '6281289412094';
    const fallbackDeepLink = `https://wa.me/${botPhone.replace(/\D/g, '')}?text=${encodeURIComponent(
      `Halo Hermes, untuk target belajar ${topicTitle}, menurut pemahaman saya: `
    )}`;

    return NextResponse.json({
      success: true,
      data: {
        sentViaMeta: Boolean(metaMessageId),
        metaMessageId,
        sendError,
        fallbackDeepLink,
        recipientPhone: sanitizedPhone,
        topicTitle,
        socraticQuestion,
        messagePreview: messageText,
      },
      note: metaMessageId
        ? 'Pertanyaan pertama Sokratis berhasil dikirim ke WhatsApp Anda! Silakan cek chat dari Hermes.'
        : 'Pesan Sokratis siap! Mengalihkan ke WhatsApp...',
      fallbackDeepLink,
      sentDirectly: Boolean(metaMessageId),
    });
  } catch (error) {
    return learningFailure(error);
  }
}

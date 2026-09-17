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
    } else {
      // User provided phone number, persist to identities for future use
      const cleanInputPhone = sanitizePhoneForMeta(rawPhone);
      if (isValidE164(cleanInputPhone)) {
        try {
          await session.db
            .from('whatsapp_identities')
            .upsert(
              { learner_id: session.learnerId, phone_number: cleanInputPhone, is_verified: true, updated_at: new Date().toISOString() },
              { onConflict: 'learner_id,phone_number' }
            );

          await session.db
            .from('learners')
            .update({ whatsapp_number: cleanInputPhone, updated_at: new Date().toISOString() })
            .eq('id', session.learnerId);
        } catch {
          // ignore non-fatal identity sync failure
        }
      }
    }

    if (!rawPhone) {
      return NextResponse.json(
        {
          success: false,
          needsPhoneNumber: true,
          error: 'Nomor WhatsApp Anda belum tersimpan. Masukkan nomor WhatsApp untuk menerima pesan dari Hermes.',
        },
        { status: 400 }
      );
    }

    // Format phone for Meta WhatsApp API (digits only, e.g. 6281234567890)
    let sanitizedPhone = sanitizePhoneForMeta(rawPhone);
    if (sanitizedPhone.startsWith('0')) {
      sanitizedPhone = `62${sanitizedPhone.slice(1)}`;
    }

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

    // 3. Formulate Socratic Question
    let socraticQuestion =
      context.moduleAttempt?.question ||
      'Jelaskan perbedaan mendasar antara tipe data primitif dan reference di JavaScript, serta apa dampaknya saat menyalin nilai objek di memori?';

    if (context.topic.ai_modules && context.topic.ai_modules.length > 0) {
      const mod1 = context.topic.ai_modules.find(m => m.moduleNumber === '01');
      if (mod1?.description && mod1.description.length > 15) {
        socraticQuestion = `Berdasarkan modul "${mod1.title}": ${mod1.description}. Bagaimana alur eksekusinya bekerja dalam kode nyata dan apa potensi bug jika salah diterapkan?`;
      }
    }

    // Ensure module_evaluations has an active evaluation record in awaiting_answer state
    const { data: existingEval } = await session.db
      .from('module_evaluations')
      .select('id, status')
      .eq('topic_id', topicId)
      .eq('learner_id', session.learnerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingEval && existingEval.status === 'queued') {
      await session.db
        .from('module_evaluations')
        .update({ status: 'awaiting_answer', question: socraticQuestion, updated_at: new Date().toISOString() })
        .eq('id', existingEval.id);
    }

    // 3. Compose WhatsApp Message Text
    const messageText =
      `🧭 *HERMES — Nomadic Compass Socratic Gatekeeper*\n\n` +
      `Halo Pembelajar! Target *${topicTitle} (Modul 01)* Anda sedang aktif.\n\n` +
      `💡 *Pertanyaan Nalar Sokratis:*\n` +
      `"${socraticQuestion}"\n\n` +
      `💬 *Cara Menjawab:*\n` +
      `Balas pesan ini langsung dengan format:\n` +
      `👉 *SOKRATIS# [jawaban penalaran Anda]*\n` +
      `_(Atau Anda dapat langsung mengirimkan rekaman suara/Voice Note)_\n\n` +
      `Jawaban Anda akan langsung diverifikasi untuk membuka kunci *Modul 02 (Aksi Nyata Proyek)*!`;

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
      `SOKRATIS# ${socraticQuestion}`
    )}`;

    return NextResponse.json({
      success: true,
      sentDirectly: !!metaMessageId,
      messageId: metaMessageId,
      toPhone: sanitizedPhone,
      question: socraticQuestion,
      fallbackDeepLink,
      note: metaMessageId
        ? 'Pesan Sokratis berhasil dikirim ke WhatsApp Anda.'
        : `Pesan disiapkan. Jika nomor belum diverifikasi di sandbox Meta, Anda dapat membuka link WhatsApp secara langsung.`,
    });
  } catch (error) {
    return learningFailure(error);
  }
}

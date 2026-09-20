import { NextResponse } from 'next/server';
import { learningSession, learningFailure, readBody, uuid, boardContext, LearningError } from '@/lib/nglakoni/server';
import { sendTextMessage } from '@/lib/whatsapp/meta-api';
import { sanitizePhoneForMeta, isValidE164 } from '@/lib/whatsapp/phone-utils';
import { attachPhoneToLearner } from '@/lib/horizon/wa-identity';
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

    // Persist phone identity (non-fatal — dispatch proceeds regardless).
    try {
      await attachPhoneToLearner(session.db, session.learnerId, sanitizedPhone);
    } catch {
      // The question can still be sent to this number.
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

    // 3. Formulate Warm Conversational Opening Question for Module 01
    const socraticQuestion = `Menurut pemahamanmu sendiri, sebenarnya apa itu ${topicTitle} dan apa peran utamanya?`;

    // Siapkan `content_hash` untuk baris evaluasi. Kolom itu NOT NULL tanpa default
    // (028:25), jadi INSERT tanpa nilai selalu gagal 23502 — dan karena error-nya
    // dulu tidak pernah dicek, baris `awaiting_answer` tidak terbentuk: balasan
    // WhatsApp jatuh ke jalur balasan generik sehingga `dialogue_history`,
    // `feedback`, dan log sentimen (deteksi kondisi pengguna) tidak pernah
    // tersimpan, dan /inbox tidak punya apa pun untuk ditampilkan.
    //
    // Hash WAJIB dihitung PostgreSQL lewat `nglakoni_module_hash` karena ikut
    // memuat `topics.desired_outcome` — kolom yang TIDAK ada di `context.topic`
    // (BoardContext hanya id/title/description/ai_modules). Baris topic diambil
    // utuh supaya hash-nya identik dengan yang dipakai RPC lain (lihat
    // `healTopicProgressSync` di lib/nglakoni/server.ts).
    const { data: topicRowForHash } = await session.db
      .from('topics')
      .select('*')
      .eq('id', topicId)
      .maybeSingle();

    const { data: hashValue, error: hashError } = topicRowForHash
      ? await session.db.rpc('nglakoni_module_hash', { p_topic: topicRowForHash })
      : { data: null, error: null };
    const contentHash = typeof hashValue === 'string' && hashValue.length > 0 ? hashValue : null;

    if (hashError || !contentHash) {
      console.error(
        '[send-socratic] content_hash tidak tersedia:',
        hashError?.message || 'hash kosong / topik tidak ditemukan'
      );
      throw new LearningError(
        'Modul 01 topik ini belum siap dievaluasi. Buka Peta Langkah Belajar, jalankan ulang pembongkaran kurikulum, lalu coba lagi.',
        409
      );
    }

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
        // Seed turns used to omit `channel`, which the web reader then
        // relabelled as 'web' regardless of where it actually came from. Tag it
        // explicitly so the transcript records the real origin (the WhatsApp
        // seed is tagged at its own write site in the webhook, not here).
        channel: 'web' as const,
        timestamp: new Date().toISOString(),
      },
    ];

    if (existingEval) {
      const { error: resetError } = await session.db
        .from('module_evaluations')
        .update({
          status: 'awaiting_answer',
          question: socraticQuestion,
          answer: null,
          feedback: null,
          // Baris ini kini mengevaluasi versi modul yang berlaku sekarang.
          // Menyamakan hash juga mencegah RPC `module-answer` menolak nanti
          // dengan 'Module content changed' (40001).
          content_hash: contentHash,
          result: {
            turn_count: 1,
            dialogue_history: initialDialogueHistory,
            covered_subtopics: [],
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingEval.id);

      if (resetError) {
        console.error('[send-socratic] gagal menyetel ulang baris evaluasi:', resetError.message);
        throw new LearningError('Gagal menyiapkan sesi evaluasi Sokratis. Silakan coba lagi.', 500);
      }
    } else {
      const { error: insertError } = await session.db
        .from('module_evaluations')
        .insert({
          learner_id: session.learnerId,
          topic_id: topicId,
          module_id: '01',
          content_hash: contentHash,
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

      if (insertError) {
        // Jangan kirim seed WhatsApp kalau barisnya gagal dibuat: tanpa baris
        // `awaiting_answer`, balasan pembelajar tidak akan pernah masuk jalur
        // Sokratis dan tidak ada `dialogue_history` yang bisa ditampilkan.
        console.error('[send-socratic] gagal membuat baris evaluasi:', insertError.message);
        throw new LearningError('Gagal memulai sesi evaluasi Sokratis. Silakan coba lagi.', 500);
      }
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

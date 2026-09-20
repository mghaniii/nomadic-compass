import { NextResponse } from 'next/server';
import { learningSession, learningFailure, readBody } from '@/lib/nglakoni/server';
import { sendTextMessage } from '@/lib/whatsapp/meta-api';
import { sanitizePhoneForMeta, isValidE164 } from '@/lib/whatsapp/phone-utils';
import { attachPhoneToLearner } from '@/lib/horizon/wa-identity';
import { evaluateCircadianSchedule } from '@/lib/horizon/circadian-guard';
import type { EmotionalFrictionState } from '@/lib/horizon/types';
import { generateContextualMotivation, type MissionCategory } from '@/lib/ai/mission-mentor';
import { composeWhatsAppMessage } from '@/lib/ai/mission-mentor';

export async function POST(request: Request) {
  try {
    const session = await learningSession(request);
    const body = await readBody(request);

    const missionTitle = typeof body.missionTitle === 'string' ? body.missionTitle.trim() : 'Misi Belajar Mandiri';
    const category = (typeof body.category === 'string' ? body.category : 'action') as MissionCategory; // 'study' | 'action' | 'reminder'
    const focusMinutes = typeof body.focusMinutes === 'number' ? body.focusMinutes : 45;
    const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
    const dueDate = typeof body.dueDate === 'string' ? body.dueDate.trim() : '';
    const dueTime = typeof body.dueTime === 'string' ? body.dueTime.trim() : '';

    // If caller specifically only wants AI motivation preview (e.g. from the form button)
    if (body.action === 'generate-motivation') {
      const motivation = await generateContextualMotivation(missionTitle, category, notes);
      return NextResponse.json({
        success: true,
        motivation,
      });
    }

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
      const cleanInputPhone = sanitizePhoneForMeta(rawPhone);
      if (isValidE164(cleanInputPhone)) {
        try {
          await attachPhoneToLearner(session.db, session.learnerId, cleanInputPhone);
        } catch {
          // Non-fatal: the mission can still be dispatched to the given
          // number even if the identity row couldn't be persisted.
        }
      }
    }

    if (!rawPhone) {
      return NextResponse.json(
        {
          success: false,
          needsPhoneNumber: true,
          error: 'Nomor WhatsApp belum terhubung. Masukkan nomor WhatsApp Anda untuk menerima pengingat misi dari Hermes.',
        },
        { status: 400 }
      );
    }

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

      const circadianEval = evaluateCircadianSchedule(
        {
          timezone: learnerProfile?.timezone,
          dndStartTime: learnerProfile?.dnd_start_time,
          activeStartTime: learnerProfile?.active_start_time,
          schedulerMode: learnerProfile?.scheduler_mode,
        },
        frictionState
      );

      if (!circadianEval.canDispatchSocratic) {
        return NextResponse.json({
          success: true,
          held: true,
          status: circadianEval.status,
          reason: circadianEval.reason,
          localTime: circadianEval.localTimeFormatted,
          dndWindow: circadianEval.dndWindow,
          canOverride: true,
          note: 'Hermes menahan pengiriman misi WhatsApp karena berada di luar jam aktif sirkadian atau terdeteksi kelelahan.',
        });
      }
    }

    // 3. Generate or use provided motivation
    const motivation = typeof body.motivationText === 'string' && body.motivationText.trim().length > 5
      ? body.motivationText.trim()
      : await generateContextualMotivation(missionTitle, category, notes);

    // 4. Compose WhatsApp Proactive Message
    let headerLabel = 'Misi Aksi Nyata (Nglakoni)';
    let actionCallout = 'Selesaikan karya fisik Anda dan unggah buktinya di Workspace Nglakoni untuk verifikasi AI!';

    if (category === 'reminder') {
      headerLabel = 'Pengingat Agenda & Tugas Personal';
      actionCallout = 'Semoga agenda Anda berjalan lancar! Anda dapat mencatat refleksinya nanti setelah selesai.';
    } else if (category === 'study') {
      headerLabel = 'Misi Pendalaman Konsep';
      actionCallout = 'Buka dialog Sokratis di Web Dashboard untuk berdiskusi bersama Pamong Hermes!';
    }

    // 4. Compose WhatsApp Proactive Message using mission-mentor module
    const waMessage = composeWhatsAppMessage({
      missionTitle,
      category,
      focusMinutes: category === 'reminder' ? 0 : focusMinutes,
      notes,
      motivation,
      dueAt: dueDate ? (dueTime ? `${dueDate}T${dueTime}:00` : `${dueDate}T00:00:00`) : null,
    });

    // 4. Dispatch WhatsApp Message
    let metaMessageId: string | null = null;
    let sendError: string | null = null;

    try {
      const sendResult = await sendTextMessage({
        to: sanitizedPhone,
        text: waMessage,
      });
      metaMessageId = sendResult.messageId;
    } catch (err) {
      sendError = (err as Error).message;
      console.warn('[send-mission] Meta WhatsApp send notice:', sendError);
    }

    // 5. Persist record in missions & mission_deliveries if DB available
    try {
      let missionId = body.missionId;
      if (!missionId) {
        const missionType =
          category === 'reminder'
            ? 'circadian_recalibration'
            : category === 'study'
            ? 'memory_fog_salvage'
            : 'nglakoni_physical_proof';

        const { data: createdMission } = await session.db
          .from('missions')
          .insert({
            learner_id: session.learnerId,
            topic_id: body.topicId || null,
            mission_type: missionType,
            title: missionTitle,
            description: notes ? `${notes}\n[Motivasi Hermes: ${motivation}]` : motivation,
            status: metaMessageId ? 'sent' : 'scheduled',
            due_at: dueDate ? new Date(dueDate).toISOString() : null,
          })
          .select('id')
          .maybeSingle();

        missionId = createdMission?.id;
      }

      if (missionId) {
        await session.db.from('mission_deliveries').insert({
          mission_id: missionId,
          channel: 'whatsapp',
          status: metaMessageId ? 'sent' : 'pending',
          sent_at: metaMessageId ? new Date().toISOString() : null,
          provider_message_id: metaMessageId,
          error_message: sendError,
        });
      }
    } catch (dbErr) {
      console.warn('[send-mission] Mission persistence notice:', dbErr);
    }

    const botPhone = process.env.META_WA_PHONE_NUMBER || process.env.WHATSAPP_PHONE_NUMBER || '6281289412094';
    const deepLink = `https://wa.me/${botPhone.replace(/\D/g, '')}?text=${encodeURIComponent('Halo Hermes, saya siap menjalankan misi ini!')}`;

    return NextResponse.json({
      success: true,
      delivered: !!metaMessageId,
      messageId: metaMessageId,
      motivation,
      messageText: waMessage,
      deepLink,
      warning: sendError ? `Notifikasi dicatat. Pengiriman langsung Meta: ${sendError}` : undefined,
    });
  } catch (error) {
    return learningFailure(error);
  }
}

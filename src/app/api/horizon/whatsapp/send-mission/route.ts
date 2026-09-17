import { NextResponse } from 'next/server';
import { learningSession, learningFailure, readBody } from '@/lib/nglakoni/server';
import { sendTextMessage } from '@/lib/whatsapp/meta-api';
import { sanitizePhoneForMeta, isValidE164 } from '@/lib/whatsapp/phone-utils';
import { AiGateway } from '@/lib/ai/gateway';
import { evaluateCircadianSchedule } from '@/lib/horizon/circadian-guard';
import type { EmotionalFrictionState } from '@/lib/horizon/types';

/**
 * Helper to generate a contextual, empowering motivation quote from Pamong Hermes
 */
async function generateContextualMotivation(
  missionTitle: string,
  category: string,
  notes?: string
): Promise<string> {
  try {
    const gateway = new AiGateway();

    const categoryContext =
      category === 'reminder'
        ? 'agenda atau janji temu lapangan penting (misal: bimbingan dosen, tenggat tugas kuliah, konsultasi proyek)'
        : category === 'action'
        ? 'misi aksi nyata / proyek fisik (misal: koding modul, membuat sketsa, implementasi langsung)'
        : 'misi belajar mandiri (sintesis konsep, eksplorasi teori, atau retensi ingatan)';

    const prompt = `Anda adalah Hermes, Pamong Sokratis dari Nomadic Compass.
Tugas Anda: Berikan 1-2 kalimat pesan motivasi bijak, empatik, dan berorientasi pada fokus nyata (BUKAN kalimat klise motivasi kosong) untuk pembelajar yang akan menjalankan misi berikut:

Judul Misi: "${missionTitle}"
Kategori Misi: ${categoryContext}
Catatan Pengguna: "${notes || '-'}"

Ketentuan:
1. Tulis dalam Bahasa Indonesia yang hangat, berwawasan, dan menyemangati.
2. Maksimal 2 kalimat padat.
3. Fokuskan pada ketenangan pikiran, memulai dari langkah kecil, dan konsistensi.

Keluarkan HANYA teks kalimat motivasinya saja, tanpa tanda petik pembuka/penutup, tanpa pembukaan ("Tentu"), tanpa markdown.`;

    const aiResponse = await gateway.chat({
      messages: [
        {
          role: 'system',
          content:
            'Anda adalah Pamong Sokratis Hermes. Balas HANYA dengan 1-2 kalimat motivasi Bahasa Indonesia yang hangat dan berwawasan.',
        },
        { role: 'user', content: prompt },
      ],
      maxTokens: 250,
      temperature: 0.3,
      timeoutMs: 15_000,
      preferredProvider: 'groq',
    });

    if (aiResponse.content && aiResponse.content.trim().length > 10) {
      return aiResponse.content.trim().replace(/^["']|["']$/g, '');
    }
  } catch (error) {
    console.warn('[send-mission] Motivation generation fallback:', error);
  }

  // Graceful fallback quotes based on category
  if (category === 'reminder') {
    return 'Tepat waktu adalah bentuk penghargaan tertinggi pada diri sendiri dan orang lain. Siapkan poin inti Anda dengan tenang; kelancaran akan mengikuti.';
  } else if (category === 'action') {
    return 'Satu baris kode atau tindakan nyata bernilai seribu kali lebih berharga daripada berjam-jam sekadar memikirkan teori. Mulailah dari langkah pertama!';
  } else {
    return 'Fokus mendalam selama 45 menit tanpa distraksi jauh lebih bermakna daripada belajar berjam-jam sambil terdistraksi. Selami pemahamannya.';
  }
}

export async function POST(request: Request) {
  try {
    const session = await learningSession(request);
    const body = await readBody(request);

    const missionTitle = typeof body.missionTitle === 'string' ? body.missionTitle.trim() : 'Misi Belajar Mandiri';
    const category = typeof body.category === 'string' ? body.category : 'action'; // 'study' | 'action' | 'reminder'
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
          // ignore identity sync failure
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
    let motivation = typeof body.motivationText === 'string' && body.motivationText.trim().length > 5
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

    let scheduleStr = '';
    if (dueDate) {
      scheduleStr = dueDate;
      if (dueTime) scheduleStr += ` pukul ${dueTime} WIB`;
    }

    const messageText =
      `*HERMES — ${headerLabel}*\n\n` +
      `Halo Pembelajar! Pengingat untuk agenda Anda:\n` +
      `*Target:* ${missionTitle}\n\n` +
      (scheduleStr ? `*Jadwal Target:* ${scheduleStr}\n` : '') +
      (category !== 'reminder' && focusMinutes > 0 ? `*Durasi Fokus:* ${focusMinutes} Menit\n` : '') +
      (notes ? `*Panduan:* ${notes}\n` : '') +
      `\n*Pesan Semangat Pamong Hermes:*\n` +
      `"${motivation}"\n\n` +
      `${actionCallout}`;

    // 4. Dispatch WhatsApp Message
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

    const botPhone = process.env.META_WA_PHONE_NUMBER || '6281289412094';
    const deepLink = `https://wa.me/${botPhone.replace(/\D/g, '')}?text=${encodeURIComponent('Halo Hermes, saya siap menjalankan misi ini!')}`;

    return NextResponse.json({
      success: true,
      delivered: !!metaMessageId,
      messageId: metaMessageId,
      motivation,
      messageText,
      deepLink,
      warning: sendError ? `Notifikasi dicatat. Pengiriman langsung Meta: ${sendError}` : undefined,
    });
  } catch (error) {
    return learningFailure(error);
  }
}

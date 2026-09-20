import { NextResponse } from 'next/server';
import { z } from 'zod';
import { learningSession, learningFailure } from '@/lib/nglakoni/server';
import { evaluateCircadianSchedule } from '@/lib/horizon/circadian-guard';
import type { EmotionalFrictionState } from '@/lib/horizon/types';
import { generateContextualMotivation } from '@/lib/ai/mission-mentor/prompt';
import { composeWhatsAppMessage } from '@/lib/ai/mission-mentor/message';
import { createHermesGatewayClient } from '@/lib/hermes/gateway-client';

const bodySchema = z.object({
  missionTitle: z.string().min(1).max(200),
  category: z.enum(['study', 'action', 'reminder']).default('action'),
  focusMinutes: z.number().int().min(15).max(180).default(45),
  notes: z.string().max(5000).optional().default(''),
  dueDate: z.string().optional().default(''),
  dueTime: z.string().optional().default(''),
  pipelineId: z.string().uuid().optional(),
  stageId: z.string().uuid().optional(),
  phoneNumber: z.string().optional(),
  forceSend: z.boolean().optional().default(false),
  topicId: z.string().uuid().optional(),
});

function missionTypeFromCategory(category: string): string {
  switch (category) {
    case 'study':
      return 'memory_fog_salvage';
    case 'reminder':
      return 'circadian_recalibration';
    default:
      return 'nglakoni_physical_proof';
  }
}

function parseDueAt(dueDate?: string, dueTime?: string): Date | null {
  if (!dueDate) return null;
  const date = new Date(dueDate + 'T00:00:00');
  if (dueTime) {
    const [h, m] = dueTime.split(':').map(Number);
    date.setHours(h, m, 0, 0);
  }
  return date;
}

function buildHermesMissionInstruction(
  missionTitle: string,
  category: string,
  notes?: string
): string {
  const categoryContext =
    category === 'reminder'
      ? 'agenda atau janji temu lapangan penting (misal: bimbingan dosen, tenggat tugas kuliah, konsultasi proyek)'
      : category === 'action'
        ? 'misi aksi nyata / proyek fisik (misal: koding modul, membuat sketsa, implementasi langsung)'
        : 'misi belajar mandiri (sintesis konsep, eksplorasi teori, atau retensi ingatan)';

  return `Anda adalah Hermes, Pamong Sokratis dari Nomadic Compass, dengan skill nomadic_mission_mentor aktif.
Tugas: Racik motivasi kontekstual dan susun pesan WhatsApp terstruktur untuk misi manual pengguna.

Judul Misi: "${missionTitle}"
Kategori: ${categoryContext}
Catatan: "${notes || '-'}"

Keluarkan HANYA JSON valid dengan fields persis:
{
  "category": "${category}",
  "motivation": "1-2 kalimat motivasi hangat, bijak, empatik, orientasi fokus nyata (bukan klise). Bahasa Indonesia.",
  "messageText": "Pesan WhatsApp lengkap siap kirim: header *HERMES — [Label]*, target, jadwal (jika ada), durasi (jika bukan reminder), panduan, motivasi dalam kutipan, call-to-action per kategori. Format Markdown WhatsApp (bold *text*)."
}

Label header per kategori:
- reminder: "Pengingat Agenda & Tugas Personal"
- action: "Misi Aksi Nyata (Nglakoni)"
- study: "Misi Pendalaman Konsep"

Call-to-action per kategori:
- reminder: "Semoga agenda Anda berjalan lancar! Anda dapat mencatat refleksinya nanti setelah selesai."
- action: "Selesaikan karya fisik Anda dan unggah buktinya di Workspace Nglakoni untuk verifikasi AI!"
- study: "Buka dialog Sokratis di Web Dashboard untuk berdiskusi bersama Pamong Hermes!"

JANGAN tambahkan field lain, JANGAN gunakan markdown code block, KELUARKAN HANYA JSON.`;
}

export async function POST(request: Request) {
  try {
    const session = await learningSession(request);
    const rawBody = await request.json();
    const parsed = bodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || 'Payload tidak valid' },
        { status: 400 }
      );
    }
    const {
      missionTitle,
      category,
      focusMinutes,
      notes,
      dueDate,
      dueTime,
      pipelineId,
      stageId,
      phoneNumber,
      forceSend,
      topicId,
    } = parsed.data;

    // 1. Resolve learner & account
    const learnerId = session.learnerId;
    const accountId = session.accountId;
    const userId = session.userId;
    const db = session.db;

    // 2. Resolve active topic if not provided
    let resolvedTopicId = topicId;
    if (!resolvedTopicId) {
      const { data: activeTopic } = await db
        .from('topics')
        .select('id')
        .eq('learner_id', learnerId)
        .eq('status', 'active')
        .order('last_activated_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (activeTopic) resolvedTopicId = activeTopic.id;
    }

    // 3. Resolve pipeline & stage
    let resolvedPipelineId = pipelineId;
    let resolvedStageId = stageId;

    if (!resolvedPipelineId) {
      // Try to get user's Nglakoni pipeline via nglakoni_pipelines
      const { data: nglakoniPipe } = await db
        .from('nglakoni_pipelines')
        .select('pipeline_id')
        .eq('account_id', accountId)
        .maybeSingle();
      if (nglakoniPipe) {
        resolvedPipelineId = nglakoniPipe.pipeline_id;
      }
    }

    // If still no pipeline, try user's first pipeline
    if (!resolvedPipelineId) {
      const { data: userPipe } = await db
        .from('pipelines')
        .select('id')
        .eq('user_id', userId)
        .order('created_at')
        .limit(1)
        .maybeSingle();
      if (userPipe) resolvedPipelineId = userPipe.id;
    }

    if (!resolvedPipelineId) {
      return NextResponse.json(
        { success: false, error: 'Belum ada pipeline. Buat pipeline terlebih dahulu.' },
        { status: 400 }
      );
    }

    // Resolve stage if not provided
    if (!resolvedStageId) {
      const { data: stages } = await db
        .from('pipeline_stages')
        .select('id')
        .eq('pipeline_id', resolvedPipelineId)
        .order('position')
        .limit(1);
      if (stages && stages.length > 0) {
        resolvedStageId = stages[0].id;
      }
    }

    // 4. Generate idempotency key for manual mission
    const crypto = await import('crypto');
    const missionHash = crypto.createHash('sha256')
      .update(`${learnerId}:${missionTitle}:${Date.now()}`)
      .digest('hex')
      .slice(0, 16);
    const idempotencyKey = `manual-mission:${learnerId}:${missionHash}`;

    // Generate missionId early for Hermes instruction
    const missionId = crypto.randomUUID();

    // 5. Generate motivation - try Hermes gateway first, fallback to AiGateway
    let motivation: string;
    let motivationSource = 'ai-gateway';

    const hermesClient = createHermesGatewayClient();
    if (hermesClient) {
      const health = await hermesClient.healthCheck();
      if (health.status === 'healthy') {
        try {
          // Build instruction for Hermes with nomadic_mission_mentor skill context
          const instruction = buildHermesMissionInstruction(missionTitle, category, notes);
          const result = await hermesClient.waitForResult(
            await hermesClient.startRun(missionId, 1, instruction),
            { deadlineMs: 18_000, pollMs: 1_000 }
          );
          motivation = result.motivation;
          motivationSource = 'hermes-gateway';
        } catch (err) {
          console.warn('[missions] Hermes gateway failed, falling back to AiGateway:', err);
          motivation = await generateContextualMotivation(missionTitle, category, notes);
        }
      } else {
        motivation = await generateContextualMotivation(missionTitle, category, notes);
      }
    } else {
      motivation = await generateContextualMotivation(missionTitle, category, notes);
    }

    // 6. Resolve phone number for WA
    let rawPhone = phoneNumber?.trim() || '';
    if (!rawPhone) {
      const { data: waIdentity } = await db
        .from('whatsapp_identities')
        .select('phone_number')
        .eq('learner_id', learnerId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (waIdentity?.phone_number) rawPhone = waIdentity.phone_number;
    }
    if (!rawPhone) {
      const { data: learner } = await db
        .from('learners')
        .select('whatsapp_number')
        .eq('id', learnerId)
        .maybeSingle();
      if (learner?.whatsapp_number) rawPhone = learner.whatsapp_number;
    }

    // 7. Circadian guard
    let circadianHold = false;
    let circadianReason = '';
    let localTimeFormatted = '';
    let dndWindow = { start: '', end: '' };

    if (!forceSend && rawPhone) {
      const [{ data: learnerProfile }, { data: latestReflection }] = await Promise.all([
        db
          .from('learners')
          .select('timezone, dnd_start_time, active_start_time, scheduler_mode')
          .eq('id', learnerId)
          .maybeSingle(),
        db
          .from('reflections')
          .select('reflection_notes, energy_level')
          .eq('learner_id', learnerId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      let frictionState: EmotionalFrictionState | null = null;
      if (latestReflection?.reflection_notes) {
        const rn = latestReflection.reflection_notes;
        if (rn.includes('[Kondisi: Lelah]') || (latestReflection.energy_level && latestReflection.energy_level <= 2)) {
          frictionState = 'Lelah';
        } else if (rn.includes('[Kondisi: Overwhelmed]')) {
          frictionState = 'Overwhelmed';
        } else if (rn.includes('[Kondisi: Stuck]')) {
          frictionState = 'Stuck';
        }
      }

      const evalResult = evaluateCircadianSchedule(
        {
          timezone: learnerProfile?.timezone,
          dndStartTime: learnerProfile?.dnd_start_time,
          activeStartTime: learnerProfile?.active_start_time,
          schedulerMode: learnerProfile?.scheduler_mode,
        },
        frictionState
      );

      localTimeFormatted = evalResult.localTimeFormatted;
      dndWindow = evalResult.dndWindow;

      if (!evalResult.canDispatchSocratic) {
        circadianHold = true;
        circadianReason = evalResult.reason;
      }
    }

    // 8. Compose WA message
    const dueAt = parseDueAt(dueDate, dueTime);
    const waMessage = composeWhatsAppMessage({
      missionTitle,
      category,
      focusMinutes: category === 'reminder' ? 0 : focusMinutes,
      notes,
      motivation,
      dueAt: dueAt?.toISOString() || null,
    });

    // 9. Atomic transaction via multiple inserts (service-role bypasses triggers)
    const dealId = crypto.randomUUID();

    // Insert mission
    const { error: missionErr } = await db.from('missions').insert({
      id: missionId,
      learner_id: learnerId,
      topic_id: resolvedTopicId || null,
      mission_type: missionTypeFromCategory(category),
      title: missionTitle,
      description: notes ? `${notes}\n[Motivasi Hermes: ${motivation}]` : motivation,
      status: circadianHold ? 'scheduled' : 'queued',
      idempotency_key: idempotencyKey,
      scheduled_at: dueAt?.toISOString() || null,
      due_at: dueAt?.toISOString() || null,
    });
    if (missionErr) throw missionErr;

    // Insert deal (linked to mission)
    const { error: dealErr } = await db.from('deals').insert({
      id: dealId,
      user_id: userId,
      account_id: accountId,
      pipeline_id: resolvedPipelineId,
      stage_id: resolvedStageId,
      mission_id: missionId,
      title: missionTitle,
      value: category === 'reminder' ? 0 : focusMinutes,
      notes: notes ? `${notes}\n[Kategori: ${category}]\n[Motivasi Hermes: ${motivation}]` : `[Kategori: ${category}]\n[Motivasi Hermes: ${motivation}]`,
      expected_close_date: dueDate || null,
      status: 'open',
    });
    if (dealErr) throw dealErr;

    // Insert mission_deliveries
    const { error: deliveryErr } = await db.from('mission_deliveries').insert({
      mission_id: missionId,
      channel: 'whatsapp',
      status: 'pending',
    });
    if (deliveryErr) throw deliveryErr;

    // 10. Enqueue outbox event for WA dispatch (if phone resolved and not held)
    let outboxStatus = 'saved_only';
    if (rawPhone && !circadianHold) {
      const { data: outboxEvent, error: outboxErr } = await db.from('outbox_events').insert({
        event_type: 'mission_reminder',
        aggregate_type: 'mission',
        aggregate_id: missionId,
        destination: 'whatsapp',
        payload: {
          to: rawPhone,
          text: waMessage,
        },
        status: 'pending',
        attempts: 0,
      }).select('id').single();

      if (!outboxErr && outboxEvent) {
        outboxStatus = 'queued';
      }
    } else if (rawPhone && circadianHold) {
      outboxStatus = 'held';
    } else {
      outboxStatus = 'needs_phone';
    }

    // Update mission status if held
    if (circadianHold) {
      await db.from('missions').update({ status: 'scheduled' }).eq('id', missionId);
    }

    return NextResponse.json({
      success: true,
      data: {
        missionId,
        dealId,
        status: outboxStatus,
        motivation,
        motivationSource,
        localTime: localTimeFormatted,
        dndWindow,
        circadianReason,
        held: circadianHold,
      },
    });
  } catch (error) {
    return learningFailure(error);
  }
}
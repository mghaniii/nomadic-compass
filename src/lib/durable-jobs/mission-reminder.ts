import type { SupabaseClient } from '@supabase/supabase-js';
import type { JobRecord } from './types';
import { evaluateCircadianSchedule } from '@/lib/horizon/circadian-guard';
import { resolveFrictionState } from '@/lib/horizon/friction';
import { enqueueOutboxEvent } from './outbox';

/**
 * Throw to request a job retry with a custom delay in seconds.
 * Handled by the dispatcher to set p_retry_delay_seconds accordingly.
 */
export class JobRetry extends Error {
  constructor(
    message: string,
    readonly delaySeconds: number = 60
  ) {
    super(message);
    this.name = 'JobRetry';
  }
}

const TERMINAL_STATUSES = new Set(['cancelled', 'completed', 'sent', 'failed']);

/**
 * Processes a scheduled mission reminder job:
 * 1. Checks if the mission still exists and is not cancelled/completed/sent.
 * 2. Evaluates the learner's circadian rhythm (DND window & emotional friction).
 *    If held, throws JobRetry(delaySeconds: 900) so it retries in 15 minutes.
 * 3. Idempotently enqueues the WhatsApp message to outbox_events.
 */
export async function processMissionReminder(
  supabase: SupabaseClient,
  job: JobRecord
): Promise<void> {
  const missionId = job.payload?.missionId as string | undefined;
  const to = job.payload?.to as string | undefined;
  const text = job.payload?.text as string | undefined;

  if (!missionId || !to || !text) {
    throw new Error(
      'mission_reminder: invalid payload (missing missionId, to, or text)'
    );
  }

  // 1. Fetch mission status
  const { data: mission, error: missionErr } = await supabase
    .from('missions')
    .select('id, status, learner_id')
    .eq('id', missionId)
    .maybeSingle();

  if (missionErr) {
    throw new Error(
      `mission_reminder: failed to query mission ${missionId}: ${missionErr.message}`
    );
  }

  if (!mission) {
    console.warn(
      `[mission_reminder] mission ${missionId} missing from database, skipping job.`
    );
    return;
  }

  if (TERMINAL_STATUSES.has(mission.status)) {
    console.info(
      `[mission_reminder] mission ${missionId} is already in terminal state "${mission.status}", skipping.`
    );
    return;
  }

  // 2. Circadian gate (profile + latest reflection)
  const [{ data: profile }, { data: reflection }] = await Promise.all([
    supabase
      .from('learners')
      .select('timezone, dnd_start_time, active_start_time, scheduler_mode')
      .eq('id', mission.learner_id)
      .maybeSingle(),
    supabase
      .from('reflections')
      .select('reflection_notes, energy_level')
      .eq('learner_id', mission.learner_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const friction = resolveFrictionState(reflection);

  const evalResult = evaluateCircadianSchedule(
    {
      timezone: profile?.timezone,
      dndStartTime: profile?.dnd_start_time,
      activeStartTime: profile?.active_start_time,
      schedulerMode: profile?.scheduler_mode,
    },
    friction
  );

  if (!evalResult.canDispatchSocratic) {
    // Circadian hold active: retry after 15 minutes (900 seconds)
    throw new JobRetry(
      `Circadian hold active: ${evalResult.reason || evalResult.status}`,
      900
    );
  }

  // 3. Idempotency: verify outbox event doesn't already exist for this mission
  const { data: existing } = await supabase
    .from('outbox_events')
    .select('id')
    .eq('aggregate_type', 'mission')
    .eq('aggregate_id', missionId)
    .eq('event_type', 'mission_reminder')
    .in('status', ['pending', 'published'])
    .maybeSingle();

  if (existing) {
    console.info(
      `[mission_reminder] outbox event already exists for mission ${missionId}, skipping duplicate insert.`
    );
    return;
  }

  // 4. Enqueue into transactional outbox
  await enqueueOutboxEvent(supabase, {
    eventType: 'mission_reminder',
    aggregateType: 'mission',
    aggregateId: missionId,
    destination: 'whatsapp',
    payload: { to, text },
  });
}

import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  EnqueueOutboxOptions,
  OutboxEventRecord,
  OutboxStatus,
} from './types';
import { sendTextMessage } from '@/lib/whatsapp/meta-api';
import { resolveWhatsAppAccessToken } from '@/lib/whatsapp/credentials';

/**
 * Enqueue a new side-effect event into the Transactional Outbox table.
 * Designed to be executed inside the same business transaction as state updates.
 *
 * `status` defaults to `'pending'` so the outbox worker picks the event up and
 * delivers it. Callers that deliver the side-effect themselves (the login
 * fast-path sends the WhatsApp reply inline for real-time UX) pass
 * `'published'` so the row stays in the table as an audit trail without the
 * worker re-sending it.
 */
export async function enqueueOutboxEvent(
  supabase: SupabaseClient,
  options: EnqueueOutboxOptions & { status?: OutboxStatus }
): Promise<OutboxEventRecord> {
  const {
    eventType,
    aggregateType,
    aggregateId = null,
    destination = 'whatsapp',
    payload,
    status = 'pending',
  } = options;

  const { data, error } = await supabase
    .from('outbox_events')
    .insert({
      event_type: eventType,
      aggregate_type: aggregateType,
      aggregate_id: aggregateId,
      destination,
      payload,
      status,
      attempts: 0,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(
      `Failed to insert outbox event [${eventType}]: ${error?.message ?? 'Unknown database error'}`
    );
  }

  return data as OutboxEventRecord;
}

/**
 * Atomic claim of pending outbox events using FOR UPDATE SKIP LOCKED.
 */
export async function claimOutboxEvents(
  supabase: SupabaseClient,
  workerId: string,
  options?: { lockSeconds?: number; maxBatch?: number }
): Promise<OutboxEventRecord[]> {
  const { lockSeconds = 60, maxBatch = 10 } = options ?? {};

  const { data, error } = await supabase.rpc('claim_outbox_events', {
    p_worker_id: workerId,
    p_lock_seconds: lockSeconds,
    p_max_batch: maxBatch,
  });

  if (error) {
    throw new Error(`Failed to claim outbox events: ${error.message}`);
  }

  return (data ?? []) as OutboxEventRecord[];
}

/**
 * Mark an outbox event as successfully published.
 */
export async function completeOutboxEvent(
  supabase: SupabaseClient,
  eventId: string
): Promise<void> {
  const { error } = await supabase.rpc('complete_outbox_event', {
    p_event_id: eventId,
  });

  if (error) {
    throw new Error(
      `Failed to complete outbox event [${eventId}]: ${error.message}`
    );
  }
}

/**
 * Mark an outbox event as failed.
 */
export async function failOutboxEvent(
  supabase: SupabaseClient,
  eventId: string,
  errorMessage: string
): Promise<void> {
  const { error } = await supabase.rpc('fail_outbox_event', {
    p_event_id: eventId,
    p_error_message: errorMessage,
  });

  if (error) {
    throw new Error(
      `Failed to record outbox failure [${eventId}]: ${error.message}`
    );
  }
}

/**
 * Dispatch an outbox event to WhatsApp using Meta Cloud API with direct .env credentials.
 */
export async function dispatchOutboxToWhatsApp(
  supabase: SupabaseClient,
  event: OutboxEventRecord
): Promise<boolean> {
  // Outbox events carry the phone_number_id that received the inbound message;
  // the access token is resolved per-tenant (env override first, decrypted
  // whatsapp_config row as fallback) rather than stored in the payload.
  const phoneNumberId =
    (event.payload.phoneNumberId as string | undefined) ??
    process.env.META_WA_PHONE_NUMBER_ID;
  if (!phoneNumberId) {
    const errorMsg =
      'Missing phone_number_id: set payload.phoneNumberId or META_WA_PHONE_NUMBER_ID';
    console.error(`[Outbox Worker] ${errorMsg}`);
    await failOutboxEvent(supabase, event.id, errorMsg);
    return false;
  }

  const accessToken = await resolveWhatsAppAccessToken(phoneNumberId);
  if (!accessToken) {
    const errorMsg = `No access token resolved for phone_number_id ${phoneNumberId}`;
    console.error(`[Outbox Worker] ${errorMsg}`);
    await failOutboxEvent(supabase, event.id, errorMsg);
    return false;
  }

  const payload = event.payload;
  if (!payload.to || !payload.text) {
    const errorMsg = `Invalid WhatsApp payload: missing 'to' or 'text'`;
    console.error(`[Outbox Worker] ${errorMsg}`);
    await failOutboxEvent(supabase, event.id, errorMsg);
    return false;
  }

  try {
    await sendTextMessage({
      phoneNumberId,
      accessToken,
      to: payload.to,
      text: payload.text,
      contextMessageId: payload.contextMessageId,
    });

    await completeOutboxEvent(supabase, event.id);

    if (event.aggregate_type === 'mission' && event.aggregate_id) {
      await supabase
        .from('mission_deliveries')
        .update({ status: 'sent', sent_at: new Date().toISOString() })
        .eq('mission_id', event.aggregate_id)
        .eq('status', 'pending');
      await supabase
        .from('missions')
        .update({ status: 'sent' })
        .eq('id', event.aggregate_id)
        .in('status', ['scheduled', 'queued']);
    }

    return true;
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error(
      `[Outbox Worker] Failed to send WhatsApp message for event [${event.id}]:`,
      errorMsg
    );
    await failOutboxEvent(supabase, event.id, errorMsg);
    return false;
  }
}

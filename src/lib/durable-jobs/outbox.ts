import type { SupabaseClient } from '@supabase/supabase-js';
import type { EnqueueOutboxOptions, OutboxEventRecord } from './types';
import { sendTextMessage } from '@/lib/whatsapp/meta-api';

/**
 * Enqueue a new side-effect event into the Transactional Outbox table.
 * Designed to be executed inside the same business transaction as state updates.
 */
export async function enqueueOutboxEvent(
  supabase: SupabaseClient,
  options: EnqueueOutboxOptions
): Promise<OutboxEventRecord> {
  const {
    eventType,
    aggregateType,
    aggregateId = null,
    destination = 'whatsapp',
    payload,
  } = options;

  const { data, error } = await supabase
    .from('outbox_events')
    .insert({
      event_type: eventType,
      aggregate_type: aggregateType,
      aggregate_id: aggregateId,
      destination,
      payload,
      status: 'pending',
      attempts: 0,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Failed to insert outbox event [${eventType}]: ${error?.message ?? 'Unknown database error'}`);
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
    throw new Error(`Failed to complete outbox event [${eventId}]: ${error.message}`);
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
    throw new Error(`Failed to record outbox failure [${eventId}]: ${error.message}`);
  }
}

/**
 * Dispatch an outbox event to WhatsApp using Meta Cloud API with direct .env credentials.
 */
export async function dispatchOutboxToWhatsApp(
  supabase: SupabaseClient,
  event: OutboxEventRecord
): Promise<boolean> {
  const accessToken = process.env.META_WA_ACCESS_TOKEN;
  const phoneNumberId = process.env.META_WA_PHONE_NUMBER_ID;

  if (!accessToken || !phoneNumberId) {
    const errorMsg = 'Missing META_WA_ACCESS_TOKEN or META_WA_PHONE_NUMBER_ID in environment variables';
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
    return true;
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error(`[Outbox Worker] Failed to send WhatsApp message for event [${event.id}]:`, errorMsg);
    await failOutboxEvent(supabase, event.id, errorMsg);
    return false;
  }
}

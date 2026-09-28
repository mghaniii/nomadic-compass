/**
-- ==============================================================================
-- 🧭 NOMADIC COMPASS: DURABLE JOB QUEUE & OUTBOX TYPE DEFINITIONS
-- Baseline: PRD v2.5.0 §3.8 (Durable Jobs) & §3.9 (Transactional Outbox)
-- ==============================================================================
*/

export type JobStatus = 'queued' | 'processing' | 'completed' | 'retry' | 'failed';

export type TaskType = 
  | 'process_inbound_webhook'
  | 'process_voice_stt'
  | 'execute_active_recall'
  | 'dispatch_proactive_mission'
  | 'verify_nglakoni_proof'
  | 'ingest_knowledge_document'
  | 'sync_dnd_scheduler';

export interface JobRecord {
  id: string;
  queue_name: string;
  task_type: TaskType | string;
  payload: Record<string, unknown>;
  status: JobStatus;
  attempts: number;
  max_attempts: number;
  lock_until: string | null;
  locked_by: string | null;
  run_at: string;
  completed_at: string | null;
  failed_at: string | null;
  error_details: Record<string, unknown> | null;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface EnqueueJobOptions {
  queueName?: string;
  taskType: TaskType | string;
  payload: Record<string, unknown>;
  runAt?: Date | string;
  maxAttempts?: number;
  idempotencyKey?: string;
}

export type OutboxStatus = 'pending' | 'processing' | 'published' | 'failed';

export type OutboxDestination = 'whatsapp' | 'internal_event' | 'email';

export interface OutboxPayload {
  to?: string;
  text?: string;
  /** phone_number_id that owns the outbound send; resolved to credentials at dispatch time. */
  phoneNumberId?: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'audio' | 'document' | 'video';
  interactiveButtons?: Array<{ id: string; title: string }>;
  contextMessageId?: string;
  [key: string]: unknown;
}

export interface OutboxEventRecord {
  id: string;
  event_type: string;
  aggregate_type: string;
  aggregate_id: string | null;
  destination: OutboxDestination | string;
  payload: OutboxPayload;
  status: OutboxStatus;
  attempts: number;
  locked_by: string | null;
  lock_until: string | null;
  published_at: string | null;
  error_message: string | null;
  created_at: string;
}

export interface EnqueueOutboxOptions {
  eventType: string;
  aggregateType: string;
  aggregateId?: string | null;
  destination?: OutboxDestination;
  payload: OutboxPayload;
}

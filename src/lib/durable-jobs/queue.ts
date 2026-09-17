import type { SupabaseClient } from '@supabase/supabase-js';
import type { EnqueueJobOptions, JobRecord } from './types';

/**
 * Enqueue a new durable job into the PostgreSQL-backed queue.
 * Safe to call from within an ongoing transaction or standard client.
 */
export async function enqueueJob(
  supabase: SupabaseClient,
  options: EnqueueJobOptions
): Promise<JobRecord> {
  const {
    queueName = 'default',
    taskType,
    payload,
    runAt = new Date().toISOString(),
    maxAttempts = 3,
    idempotencyKey,
  } = options;

  const runAtIso = runAt instanceof Date ? runAt.toISOString() : runAt;

  const { data, error } = await supabase
    .from('jobs')
    .insert({
      queue_name: queueName,
      task_type: taskType,
      payload,
      status: 'queued',
      run_at: runAtIso,
      max_attempts: maxAttempts,
      attempts: 0,
      idempotency_key: idempotencyKey ?? null,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Failed to enqueue job [${taskType}]: ${error?.message ?? 'Unknown database error'}`);
  }

  return data as JobRecord;
}

/**
 * Atomic claim of pending/expired jobs using PostgreSQL FOR UPDATE SKIP LOCKED.
 * Guarantees zero duplicate execution across concurrent workers.
 */
export async function claimJobs(
  supabase: SupabaseClient,
  workerId: string,
  options?: { lockSeconds?: number; maxBatch?: number }
): Promise<JobRecord[]> {
  const { lockSeconds = 60, maxBatch = 1 } = options ?? {};

  const { data, error } = await supabase.rpc('claim_jobs', {
    p_worker_id: workerId,
    p_lock_seconds: lockSeconds,
    p_max_batch: maxBatch,
  });

  if (error) {
    throw new Error(`Failed to claim jobs: ${error.message}`);
  }

  return (data ?? []) as JobRecord[];
}

/**
 * Mark a claimed job as completed.
 */
export async function completeJob(
  supabase: SupabaseClient,
  jobId: string,
  resultDetails: Record<string, unknown> = {}
): Promise<void> {
  const { error } = await supabase.rpc('complete_job', {
    p_job_id: jobId,
    p_result_details: resultDetails,
  });

  if (error) {
    throw new Error(`Failed to complete job [${jobId}]: ${error.message}`);
  }
}

/**
 * Mark a job as retry (if attempts < max_attempts) or failed permanently.
 */
export async function failOrRetryJob(
  supabase: SupabaseClient,
  jobId: string,
  errorDetails: Record<string, unknown> = {},
  retryDelaySeconds = 60
): Promise<void> {
  const { error } = await supabase.rpc('fail_or_retry_job', {
    p_job_id: jobId,
    p_error_details: errorDetails,
    p_retry_delay_seconds: retryDelaySeconds,
  });

  if (error) {
    throw new Error(`Failed to record job failure/retry [${jobId}]: ${error.message}`);
  }
}

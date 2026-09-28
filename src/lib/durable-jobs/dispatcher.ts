import type { SupabaseClient } from '@supabase/supabase-js';
import type { JobRecord } from './types';
import { claimJobs, completeJob, failOrRetryJob } from './queue';
import {
  processInboundWebhook,
  type WhatsAppWebhookEntry,
} from '@/lib/whatsapp/inbound-message-processor';
import { processMissionReminder, JobRetry } from './mission-reminder';

/**
 * Task types this Next.js worker is allowed to claim. Anything outside this
 * set is left for its owning consumer — `socratic-deep-evaluation`, for
 * instance, is claimed by the Python bridge via its own RPC.
 */
export const OWNED_TASK_TYPES = [
  'process_inbound_webhook',
  'mission_reminder',
] as const;

type JobHandler = (job: JobRecord, supabase: SupabaseClient) => Promise<void>;

const handlers: Record<string, JobHandler> = {
  async process_inbound_webhook(job) {
    const body = job.payload?.body;
    if (!body || typeof body !== 'object' || !('entry' in body)) {
      throw new Error('process_inbound_webhook job is missing payload.body');
    }
    await processInboundWebhook(body as { entry?: WhatsAppWebhookEntry[] });
  },
  async mission_reminder(job, supabase) {
    await processMissionReminder(supabase, job);
  },
};

/**
 * Run a single claimed job through its registered handler and record the
 * outcome. Unknown task types are completed as skipped rather than failed —
 * they should never have been claimed (see OWNED_TASK_TYPES), so failing them
 * would mask a routing bug as a job failure.
 */
export async function processJob(
  job: JobRecord,
  supabase?: SupabaseClient
): Promise<void> {
  if (!Object.prototype.hasOwnProperty.call(handlers, job.task_type)) {
    console.warn(
      `[dispatcher] no handler for task_type "${job.task_type}"; skipping job ${job.id}`
    );
    return;
  }

  try {
    await handlers[job.task_type](job, supabase!);
  } catch (err) {
    const errorDetails = {
      message: err instanceof Error ? err.message : String(err),
      ...(err instanceof Error && err.stack ? { stack: err.stack } : {}),
    };
    console.error(
      `[dispatcher] job ${job.id} [${job.task_type}] failed:`,
      errorDetails.message
    );
    throw err;
  }
}

/**
 * Claim-and-process loop entrypoint for a single worker batch. Returns the
 * outcome counts so the cron route can report them without knowing the
 * dispatch internals.
 */
export async function runJobBatch(
  supabase: SupabaseClient,
  workerId: string,
  options?: { lockSeconds?: number; maxBatch?: number }
): Promise<{
  claimed: number;
  succeeded: number;
  failed: number;
  skipped: number;
}> {
  const { lockSeconds = 120, maxBatch = 5 } = options ?? {};

  const jobs = await claimJobsForOwnedTasks(supabase, workerId, {
    lockSeconds,
    maxBatch,
  });

  let succeeded = 0;
  let failed = 0;
  let skipped = 0;

  for (const job of jobs) {
    try {
      await processJob(job, supabase);
      await completeJob(supabase, job.id, { taskType: job.task_type });
      succeeded += 1;
    } catch (err) {
      const errorDetails = {
        message: err instanceof Error ? err.message : String(err),
      };
      const retryDelay = err instanceof JobRetry ? err.delaySeconds : 60;
      await failOrRetryJob(supabase, job.id, errorDetails, retryDelay).catch(
        (failErr) => {
          console.error(
            `[dispatcher] could not record failure for job ${job.id}:`,
            failErr
          );
        }
      );
      failed += 1;
    }
  }

  skipped = jobs.length - succeeded - failed;
  return { claimed: jobs.length, succeeded, failed, skipped };
}

async function claimJobsForOwnedTasks(
  supabase: SupabaseClient,
  workerId: string,
  options: { lockSeconds: number; maxBatch: number }
): Promise<JobRecord[]> {
  // Claim per task type so the SQL filter (migration 034) keeps the claim
  // scoped even if a foreign task type shares the `queued` state.
  const claimed: JobRecord[] = [];
  for (const taskType of OWNED_TASK_TYPES) {
    const jobs = await claimJobs(supabase, workerId, {
      lockSeconds: options.lockSeconds,
      maxBatch: options.maxBatch,
      taskType,
    });
    claimed.push(...jobs);
  }
  return claimed;
}

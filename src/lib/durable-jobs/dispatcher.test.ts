import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { processJob, runJobBatch, OWNED_TASK_TYPES } from './dispatcher';
import * as queue from './queue';
import * as processor from '@/lib/whatsapp/inbound-message-processor';
import * as reminder from './mission-reminder';
import { JobRetry } from './mission-reminder';
import type { JobRecord } from './types';

vi.mock('@/lib/whatsapp/inbound-message-processor', () => ({
  processInboundWebhook: vi.fn(),
}));

vi.mock('./mission-reminder', () => {
  class MockJobRetry extends Error {
    constructor(
      message: string,
      readonly delaySeconds: number = 60
    ) {
      super(message);
      this.name = 'JobRetry';
    }
  }

  return {
    JobRetry: MockJobRetry,
    processMissionReminder: vi.fn(),
  };
});

vi.mock('./queue', () => ({
  claimJobs: vi.fn(),
  completeJob: vi.fn(),
  failOrRetryJob: vi.fn().mockResolvedValue(undefined),
}));

const baseJob = (overrides: Partial<JobRecord> = {}): JobRecord => ({
  id: 'job-1',
  queue_name: 'whatsapp_inbound',
  task_type: 'process_inbound_webhook',
  payload: { dedupeKey: 'meta:msg:1', body: { entry: [] } },
  status: 'processing',
  attempts: 1,
  max_attempts: 3,
  lock_until: null,
  locked_by: 'worker-1',
  run_at: new Date().toISOString(),
  completed_at: null,
  failed_at: null,
  error_details: null,
  idempotency_key: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  ...overrides,
});

describe('job dispatcher', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('owns only Next.js task types and never the bridge queue', () => {
    expect(OWNED_TASK_TYPES).toEqual(['process_inbound_webhook', 'mission_reminder']);
    expect(OWNED_TASK_TYPES).not.toContain('socratic-deep-evaluation');
  });

  it('runs the inbound handler for a well-formed job', async () => {
    const job = baseJob();
    await processJob(job);

    expect(processor.processInboundWebhook).toHaveBeenCalledWith(job.payload.body);
  });

  it('runs the mission_reminder handler for a mission_reminder job', async () => {
    const job = baseJob({
      task_type: 'mission_reminder',
      payload: { missionId: 'm-1', to: '628123', text: 'Reminder' },
    });
    const supabase = {} as SupabaseClient;
    await processJob(job, supabase);

    expect(reminder.processMissionReminder).toHaveBeenCalledWith(supabase, job);
  });

  it('skips unknown task types instead of failing them', async () => {
    const job = baseJob({ task_type: 'socratic-deep-evaluation' });
    await expect(processJob(job)).resolves.toBeUndefined();
    expect(processor.processInboundWebhook).not.toHaveBeenCalled();
  });

  it('rejects a job whose payload has no body for process_inbound_webhook', async () => {
    const job = baseJob({ payload: {} });
    await expect(processJob(job)).rejects.toThrow(/payload\.body/);
  });

  it('completes the job when the handler succeeds', async () => {
    vi.mocked(queue.claimJobs).mockImplementation(async (_sb, _w, opts) =>
      opts?.taskType === 'process_inbound_webhook' ? [baseJob()] : []
    );
    const supabase = {} as SupabaseClient;

    const result = await runJobBatch(supabase, 'worker-1', { maxBatch: 5 });

    expect(result).toEqual({ claimed: 1, succeeded: 1, failed: 0, skipped: 0 });
    expect(queue.completeJob).toHaveBeenCalledWith(supabase, 'job-1', expect.any(Object));
    expect(queue.failOrRetryJob).not.toHaveBeenCalled();
  });

  it('records failure and retries when the handler throws standard error', async () => {
    vi.mocked(queue.claimJobs).mockImplementation(async (_sb, _w, opts) =>
      opts?.taskType === 'process_inbound_webhook' ? [baseJob()] : []
    );
    vi.mocked(processor.processInboundWebhook).mockRejectedValue(new Error('boom'));
    const supabase = {} as SupabaseClient;

    const result = await runJobBatch(supabase, 'worker-1');

    expect(result.failed).toBe(1);
    expect(queue.failOrRetryJob).toHaveBeenCalledWith(
      supabase,
      'job-1',
      expect.objectContaining({ message: 'boom' }),
      60
    );
    expect(queue.completeJob).not.toHaveBeenCalled();
  });

  it('records custom retry delay when handler throws JobRetry', async () => {
    const reminderJob = baseJob({
      task_type: 'mission_reminder',
      payload: { missionId: 'm-1', to: '628123', text: 'Reminder' },
    });
    vi.mocked(queue.claimJobs).mockImplementation(async (_sb, _w, opts) =>
      opts?.taskType === 'mission_reminder' ? [reminderJob] : []
    );
    vi.mocked(reminder.processMissionReminder).mockRejectedValue(
      new JobRetry('circadian hold', 900)
    );
    const supabase = {} as SupabaseClient;

    const result = await runJobBatch(supabase, 'worker-1');

    expect(result.failed).toBe(1);
    expect(queue.failOrRetryJob).toHaveBeenCalledWith(
      supabase,
      'job-1',
      expect.objectContaining({ message: 'circadian hold' }),
      900
    );
    expect(queue.completeJob).not.toHaveBeenCalled();
  });

  it('claims per owned task type so the SQL filter stays scoped', async () => {
    vi.mocked(queue.claimJobs).mockResolvedValue([]);

    await runJobBatch({} as SupabaseClient, 'worker-1');

    expect(queue.claimJobs).toHaveBeenCalledWith(
      expect.anything(),
      'worker-1',
      expect.objectContaining({ taskType: 'process_inbound_webhook' })
    );
    expect(queue.claimJobs).toHaveBeenCalledWith(
      expect.anything(),
      'worker-1',
      expect.objectContaining({ taskType: 'mission_reminder' })
    );
  });

  it('reports nothing to process when the queue is empty', async () => {
    vi.mocked(queue.claimJobs).mockResolvedValue([]);

    const result = await runJobBatch({} as SupabaseClient, 'worker-1');

    expect(result).toEqual({ claimed: 0, succeeded: 0, failed: 0, skipped: 0 });
  });
});

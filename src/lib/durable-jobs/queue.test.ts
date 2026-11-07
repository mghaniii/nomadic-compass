import { describe, it, expect, vi, beforeEach } from 'vitest';
import { enqueueJob, claimJobs, completeJob, failOrRetryJob } from './queue';
import { enqueueOutboxEvent, claimOutboxEvents, dispatchOutboxToWhatsApp } from './outbox';
import type { SupabaseClient } from '@supabase/supabase-js';
import * as metaApi from '@/lib/whatsapp/meta-api';

vi.mock('@/lib/whatsapp/meta-api', () => ({
  sendTextMessage: vi.fn(),
}));

// Token resolution now reads env/db via the credentials helper; stub it so the
// dispatch test never builds a real Supabase client.
vi.mock('@/lib/whatsapp/credentials', () => ({
  resolveWhatsAppAccessToken: vi.fn().mockResolvedValue('mock-access-token'),
}));

describe('Durable Job Queue (queue.ts)', () => {
  let mockSupabase: Partial<SupabaseClient>;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('enqueues a new job with default parameters', async () => {
    const singleMock = vi.fn().mockResolvedValue({
      data: {
        id: 'job-123',
        queue_name: 'default',
        task_type: 'process_inbound_webhook',
        payload: { test: true },
        status: 'queued',
      },
      error: null,
    });

    const selectMock = vi.fn().mockReturnValue({ single: singleMock });
    const insertMock = vi.fn().mockReturnValue({ select: selectMock });
    const fromMock = vi.fn().mockReturnValue({ insert: insertMock });

    mockSupabase = {
      from: fromMock as unknown as SupabaseClient['from'],
    };

    const result = await enqueueJob(mockSupabase as SupabaseClient, {
      taskType: 'process_inbound_webhook',
      payload: { test: true },
    });

    expect(fromMock).toHaveBeenCalledWith('jobs');
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        queue_name: 'default',
        task_type: 'process_inbound_webhook',
        status: 'queued',
        max_attempts: 3,
        idempotency_key: null,
      })
    );
    expect(result.id).toBe('job-123');
  });

  it('persists an explicit idempotency key for durable business effects', async () => {
    const singleMock = vi.fn().mockResolvedValue({ data: { id: 'job-idempotent' }, error: null });
    const insertMock = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({ single: singleMock }),
    });
    const fromMock = vi.fn().mockReturnValue({ insert: insertMock });

    await enqueueJob({ from: fromMock } as unknown as SupabaseClient, {
      queueName: 'nglakoni',
      taskType: 'socratic-deep-evaluation',
      payload: { attemptId: 'attempt-1', dialogueVersion: 2 },
      idempotencyKey: 'socratic-deep:attempt-1:2',
    });

    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ idempotency_key: 'socratic-deep:attempt-1:2' })
    );
  });

  it('calls claim_jobs RPC with correct parameters', async () => {
    const rpcMock = vi.fn().mockResolvedValue({
      data: [{ id: 'job-1', task_type: 'process_inbound_webhook', status: 'processing' }],
      error: null,
    });

    mockSupabase = {
      rpc: rpcMock as unknown as SupabaseClient['rpc'],
    };

    const jobs = await claimJobs(mockSupabase as SupabaseClient, 'worker-1', {
      lockSeconds: 45,
      maxBatch: 2,
    });

    expect(rpcMock).toHaveBeenCalledWith('claim_jobs', {
      p_worker_id: 'worker-1',
      p_lock_seconds: 45,
      p_max_batch: 2,
    });
    expect(jobs.length).toBe(1);
    expect(jobs[0].id).toBe('job-1');
  });

  it('scopes claim_jobs to a task_type so foreign queues are not stolen', async () => {
    const rpcMock = vi.fn().mockResolvedValue({ data: [], error: null });

    mockSupabase = {
      rpc: rpcMock as unknown as SupabaseClient['rpc'],
    };

    await claimJobs(mockSupabase as SupabaseClient, 'worker-1', {
      taskType: 'process_inbound_webhook',
      queueName: 'whatsapp_inbound',
    });

    expect(rpcMock).toHaveBeenCalledWith('claim_jobs', {
      p_worker_id: 'worker-1',
      p_lock_seconds: 60,
      p_max_batch: 1,
      p_task_type: 'process_inbound_webhook',
      p_queue_name: 'whatsapp_inbound',
    });
  });

  it('calls complete_job RPC properly', async () => {
    const rpcMock = vi.fn().mockResolvedValue({ error: null });

    mockSupabase = {
      rpc: rpcMock as unknown as SupabaseClient['rpc'],
    };

    await completeJob(mockSupabase as SupabaseClient, 'job-123', { success: true });

    expect(rpcMock).toHaveBeenCalledWith('complete_job', {
      p_job_id: 'job-123',
      p_result_details: { success: true },
    });
  });

  it('calls fail_or_retry_job RPC with delay parameter', async () => {
    const rpcMock = vi.fn().mockResolvedValue({ error: null });

    mockSupabase = {
      rpc: rpcMock as unknown as SupabaseClient['rpc'],
    };

    await failOrRetryJob(mockSupabase as SupabaseClient, 'job-123', { reason: 'timeout' }, 120);

    expect(rpcMock).toHaveBeenCalledWith('fail_or_retry_job', {
      p_job_id: 'job-123',
      p_error_details: { reason: 'timeout' },
      p_retry_delay_seconds: 120,
    });
  });
});

describe('Transactional Outbox Pattern (outbox.ts)', () => {
  let mockSupabase: Partial<SupabaseClient>;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.META_WA_ACCESS_TOKEN = 'test-token';
    process.env.META_WA_PHONE_NUMBER_ID = 'test-phone-id';
  });

  it('enqueues an outbox event', async () => {
    const singleMock = vi.fn().mockResolvedValue({
      data: {
        id: 'outbox-1',
        event_type: 'send_whatsapp_message',
        aggregate_type: 'mission',
        status: 'pending',
      },
      error: null,
    });

    const selectMock = vi.fn().mockReturnValue({ single: singleMock });
    const insertMock = vi.fn().mockReturnValue({ select: selectMock });
    const fromMock = vi.fn().mockReturnValue({ insert: insertMock });

    mockSupabase = {
      from: fromMock as unknown as SupabaseClient['from'],
    };

    const result = await enqueueOutboxEvent(mockSupabase as SupabaseClient, {
      eventType: 'send_whatsapp_message',
      aggregateType: 'mission',
      payload: { to: '6281234567890', text: 'Halo Learner!' },
    });

    expect(fromMock).toHaveBeenCalledWith('outbox_events');
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event_type: 'send_whatsapp_message',
        aggregate_type: 'mission',
        destination: 'whatsapp',
        status: 'pending',
      })
    );
    expect(result.id).toBe('outbox-1');
  });

  it('claims outbox events via RPC', async () => {
    const rpcMock = vi.fn().mockResolvedValue({
      data: [{ id: 'outbox-1', status: 'processing' }],
      error: null,
    });

    mockSupabase = {
      rpc: rpcMock as unknown as SupabaseClient['rpc'],
    };

    const events = await claimOutboxEvents(mockSupabase as SupabaseClient, 'worker-outbox-1', {
      lockSeconds: 30,
      maxBatch: 5,
    });

    expect(rpcMock).toHaveBeenCalledWith('claim_outbox_events', {
      p_worker_id: 'worker-outbox-1',
      p_lock_seconds: 30,
      p_max_batch: 5,
    });
    expect(events.length).toBe(1);
  });

  it('dispatches outbox event to WhatsApp and marks published', async () => {
    const rpcMock = vi.fn().mockResolvedValue({ error: null });
    vi.mocked(metaApi.sendTextMessage).mockResolvedValue({ messageId: 'meta-msg-123' });

    mockSupabase = {
      rpc: rpcMock as unknown as SupabaseClient['rpc'],
    };

    const outboxRecord = {
      id: 'outbox-123',
      event_type: 'mission_notification',
      aggregate_type: 'mission',
      aggregate_id: null,
      destination: 'whatsapp',
      // The phone_number_id that received the inbound message; credentials are
      // resolved per-tenant at dispatch time, never stored in the payload.
      payload: { to: '6281234567890', text: 'Tugas harian sudah siap!', phoneNumberId: 'test-phone-id' },
      status: 'processing' as const,
      attempts: 1,
      locked_by: 'worker-1',
      lock_until: null,
      published_at: null,
      error_message: null,
      created_at: new Date().toISOString(),
    };

    const success = await dispatchOutboxToWhatsApp(mockSupabase as SupabaseClient, outboxRecord);

    expect(success).toBe(true);
    expect(metaApi.sendTextMessage).toHaveBeenCalledWith({
      phoneNumberId: 'test-phone-id',
      accessToken: 'mock-access-token',
      to: '6281234567890',
      text: 'Tugas harian sudah siap!',
      contextMessageId: undefined,
    });
    expect(rpcMock).toHaveBeenCalledWith('complete_outbox_event', {
      p_event_id: 'outbox-123',
    });
  });

  it('fails the outbox event when no access token resolves', async () => {
    const { resolveWhatsAppAccessToken } = await import('@/lib/whatsapp/credentials');
    vi.mocked(resolveWhatsAppAccessToken).mockResolvedValueOnce(null);

    const rpcMock = vi.fn().mockResolvedValue({ error: null });
    mockSupabase = { rpc: rpcMock as unknown as SupabaseClient['rpc'] };

    const outboxRecord = {
      id: 'outbox-no-token',
      event_type: 'mission_notification',
      aggregate_type: 'mission',
      aggregate_id: null,
      destination: 'whatsapp',
      payload: { to: '6281234567890', text: 'hi', phoneNumberId: 'test-phone-id' },
      status: 'processing' as const,
      attempts: 1,
      locked_by: 'worker-1',
      lock_until: null,
      published_at: null,
      error_message: null,
      created_at: new Date().toISOString(),
    };

    const success = await dispatchOutboxToWhatsApp(mockSupabase as SupabaseClient, outboxRecord);

    expect(success).toBe(false);
    expect(metaApi.sendTextMessage).not.toHaveBeenCalled();
    expect(rpcMock).toHaveBeenCalledWith('fail_outbox_event', {
      p_event_id: 'outbox-no-token',
      p_error_message: expect.stringContaining('test-phone-id'),
    });
  });

  it('fails the outbox event when the payload has no phone_number_id', async () => {
    // Guard against an ambient META_WA_PHONE_NUMBER_ID satisfying the fallback.
    const savedPhoneId = process.env.META_WA_PHONE_NUMBER_ID;
    delete process.env.META_WA_PHONE_NUMBER_ID;

    const rpcMock = vi.fn().mockResolvedValue({ error: null });
    mockSupabase = { rpc: rpcMock as unknown as SupabaseClient['rpc'] };

    const outboxRecord = {
      id: 'outbox-no-phoneid',
      event_type: 'mission_notification',
      aggregate_type: 'mission',
      aggregate_id: null,
      destination: 'whatsapp',
      payload: { to: '6281234567890', text: 'hi' },
      status: 'processing' as const,
      attempts: 1,
      locked_by: 'worker-1',
      lock_until: null,
      published_at: null,
      error_message: null,
      created_at: new Date().toISOString(),
    };

    const success = await dispatchOutboxToWhatsApp(mockSupabase as SupabaseClient, outboxRecord);

    expect(success).toBe(false);
    expect(rpcMock).toHaveBeenCalledWith('fail_outbox_event', {
      p_event_id: 'outbox-no-phoneid',
      p_error_message: expect.stringContaining('phone_number_id'),
    });

    if (savedPhoneId !== undefined) process.env.META_WA_PHONE_NUMBER_ID = savedPhoneId;
  });
});

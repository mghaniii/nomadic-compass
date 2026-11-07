import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processMissionReminder, JobRetry } from './mission-reminder';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { JobRecord } from './types';

// Mock outbox module
vi.mock('./outbox', () => ({
  enqueueOutboxEvent: vi.fn().mockResolvedValue({ id: 'outbox-1' }),
}));

import { enqueueOutboxEvent } from './outbox';

describe('processMissionReminder handler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockJob: JobRecord = {
    id: 'job-100',
    queue_name: 'default',
    task_type: 'mission_reminder',
    payload: {
      missionId: 'mission-abc',
      to: '628123456789',
      text: '*HERMES — Pengingat Agenda* Test',
    },
    status: 'queued',
    attempts: 0,
    max_attempts: 48,
    run_at: new Date().toISOString(),
    lock_until: null,
    locked_by: null,
    completed_at: null,
    failed_at: null,
    error_details: null,
    idempotency_key: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  it('throws JobRetry(900) when learner is in circadian hold / DND', async () => {
    const mockFrom = vi.fn().mockImplementation((table: string) => {
      if (table === 'missions') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 'mission-abc',
                  status: 'scheduled',
                  learner_id: 'learner-1',
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'learners') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  timezone: 'Asia/Jakarta',
                  dnd_start_time: '00:00:00',
                  active_start_time: '23:59:00',
                  scheduler_mode: 'hybrid',
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'reflections') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                limit: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: {
                      reflection_notes: '[Kondisi: Lelah]',
                      energy_level: 1,
                    },
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    const mockSupabase = { from: mockFrom } as unknown as SupabaseClient;

    let thrownError: unknown;
    try {
      await processMissionReminder(mockSupabase, mockJob);
    } catch (err) {
      thrownError = err;
    }

    expect(thrownError).toBeInstanceOf(JobRetry);
    expect((thrownError as JobRetry).delaySeconds).toBe(900);
    expect(enqueueOutboxEvent).not.toHaveBeenCalled();
  });

  it('enqueues outbox event when circadian gate is clear', async () => {
    const mockFrom = vi.fn().mockImplementation((table: string) => {
      if (table === 'missions') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 'mission-abc',
                  status: 'queued',
                  learner_id: 'learner-1',
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'learners') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  timezone: 'Asia/Jakarta',
                  dnd_start_time: '23:00:00',
                  active_start_time: '06:00:00',
                  scheduler_mode: 'hybrid',
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'reflections') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                limit: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { reflection_notes: 'Fokus tinggi', energy_level: 5 },
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'outbox_events') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  in: vi.fn().mockReturnValue({
                    maybeSingle: vi
                      .fn()
                      .mockResolvedValue({ data: null, error: null }),
                  }),
                }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    const mockSupabase = { from: mockFrom } as unknown as SupabaseClient;

    await processMissionReminder(mockSupabase, mockJob);

    expect(enqueueOutboxEvent).toHaveBeenCalledWith(mockSupabase, {
      eventType: 'mission_reminder',
      aggregateType: 'mission',
      aggregateId: 'mission-abc',
      destination: 'whatsapp',
      payload: {
        to: '628123456789',
        text: '*HERMES — Pengingat Agenda* Test',
      },
    });
  });

  it('skips enqueueing if an outbox event already exists (idempotency)', async () => {
    const mockFrom = vi.fn().mockImplementation((table: string) => {
      if (table === 'missions') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 'mission-abc',
                  status: 'queued',
                  learner_id: 'learner-1',
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'learners') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  timezone: 'Asia/Jakarta',
                  dnd_start_time: '23:00:00',
                  active_start_time: '06:00:00',
                  scheduler_mode: 'hybrid',
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'reflections') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                limit: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { reflection_notes: 'Tenang', energy_level: 4 },
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'outbox_events') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  in: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: { id: 'existing-outbox' },
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    const mockSupabase = { from: mockFrom } as unknown as SupabaseClient;

    await processMissionReminder(mockSupabase, mockJob);

    expect(enqueueOutboxEvent).not.toHaveBeenCalled();
  });

  it('skips execution if mission is already terminal (completed/sent/cancelled)', async () => {
    const mockFrom = vi.fn().mockImplementation((table: string) => {
      if (table === 'missions') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 'mission-abc',
                  status: 'sent',
                  learner_id: 'learner-1',
                },
                error: null,
              }),
            }),
          }),
        };
      }
      return {};
    });

    const mockSupabase = { from: mockFrom } as unknown as SupabaseClient;

    await processMissionReminder(mockSupabase, mockJob);

    expect(enqueueOutboxEvent).not.toHaveBeenCalled();
  });
});

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { buildHermesMissionInstruction, POST } from './route';

const { mockEnqueueJob, mockDb } = vi.hoisted(() => {
  const mockEnqueueJob = vi.fn().mockResolvedValue({ id: 'job-1' });

  const mockDb = {
    from: vi.fn().mockImplementation((table: string) => {
      if (table === 'topics') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockReturnValue({
                  limit: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: { id: '00000000-0000-0000-0000-000000000001' },
                    }),
                  }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'nglakoni_pipelines') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { pipeline_id: '00000000-0000-0000-0000-000000000002' },
              }),
            }),
          }),
        };
      }
      if (table === 'pipeline_stages') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue({
                  data: [{ id: '00000000-0000-0000-0000-000000000003' }],
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'whatsapp_identities') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                limit: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { phone_number: '628123456789' },
                  }),
                }),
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
                    data: { reflection_notes: 'Fokus', energy_level: 5 },
                  }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'missions' || table === 'deals' || table === 'mission_deliveries') {
        return {
          insert: vi.fn().mockResolvedValue({ error: null }),
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: null }),
          }),
        };
      }
      return {};
    }),
  };

  return { mockEnqueueJob, mockDb };
});

vi.mock('@/lib/durable-jobs/queue', () => ({
  enqueueJob: (...args: unknown[]) => mockEnqueueJob(...args),
}));

vi.mock('@/lib/hermes/gateway-client', () => ({
  createHermesGatewayClient: vi.fn().mockReturnValue(null),
}));

vi.mock('@/lib/ai/mission-mentor/prompt', () => ({
  generateContextualMotivation: vi.fn().mockResolvedValue('Fokus pada langkah nyata!'),
}));

vi.mock('@/lib/nglakoni/server', () => ({
  learningSession: vi.fn().mockResolvedValue({
    learnerId: '00000000-0000-0000-0000-00000000000a',
    accountId: '00000000-0000-0000-0000-00000000000b',
    userId: '00000000-0000-0000-0000-00000000000c',
    db: mockDb,
  }),
  learningFailure: (err: unknown) =>
    new Response(JSON.stringify({ error: String(err) }), { status: 500 }),
}));

describe('buildHermesMissionInstruction — intent-only (saran konfigurasi §8)', () => {
  it('memuat nama skill + data misi sebagai intent', () => {
    const instruction = buildHermesMissionInstruction(
      'Selesaikan modul autentikasi',
      'action',
      'Fokus pada session handling'
    );

    expect(instruction).toContain('nomadic_mission_mentor');
    expect(instruction).toContain('Selesaikan modul autentikasi');
    expect(instruction).toContain('action');
    expect(instruction).toContain('Fokus pada session handling');
  });

  it('mengisi notes dengan "-" saat tidak diberikan', () => {
    const instruction = buildHermesMissionInstruction('Bimbingan dosen', 'reminder');
    expect(instruction).toContain('Notes: -');
    expect(instruction).toContain('Bimbingan dosen');
    expect(instruction).toContain('reminder');
  });

  it('tidak lagi menduplikasi kontrak output SKILL.md', () => {
    const instruction = buildHermesMissionInstruction('Modul autentikasi', 'action', 'catatan');
    expect(instruction).not.toContain('Keluarkan HANYA JSON');
    expect(instruction).not.toContain('Label header');
    expect(instruction).not.toContain('Call-to-action');
    expect(instruction).not.toContain('Pamong Sokratis');
    expect(instruction).not.toContain('messageText');
    expect(instruction).not.toContain('"motivation"');
  });

  it('tetap meminta JSON valid sesuai format skill', () => {
    const instruction = buildHermesMissionInstruction('Modul autentikasi', 'study');
    expect(instruction).toContain('Return only the JSON defined by the skill');
    expect(instruction).toContain('No code fences');
    expect(instruction).toContain('"category" set to study');
  });

  it('ringkas (intent-only), bukan prompt lengkap', () => {
    const instruction = buildHermesMissionInstruction('Modul autentikasi', 'action', 'catatan');
    expect(instruction.length).toBeLessThan(400);
  });
});

describe('POST /api/horizon/missions — durable reminder queueing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('enqueues a mission_reminder job with future runAt for scheduled reminders', async () => {
    const req = new Request('http://localhost:3000/api/horizon/missions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        missionTitle: 'Bimbingan Skripsi Besok',
        category: 'reminder',
        dueDate: '2028-10-15',
        dueTime: '09:00',
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.status).toBe('scheduled');

    expect(mockEnqueueJob).toHaveBeenCalledTimes(1);
    expect(mockEnqueueJob).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        queueName: 'default',
        taskType: 'mission_reminder',
        maxAttempts: 48,
        runAt: new Date('2028-10-15T09:00:00'),
        payload: expect.objectContaining({
          to: '628123456789',
        }),
      })
    );
  });
});

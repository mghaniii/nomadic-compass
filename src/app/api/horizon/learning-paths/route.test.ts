import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockLearningSession = vi.fn();
const mockReadBody = vi.fn();

vi.mock('@/lib/nglakoni/server', () => {
  class LearningError extends Error {
    status: number;
    constructor(message: string, status = 400) {
      super(message);
      this.status = status;
    }
  }

  return {
    learningSession: (...args: unknown[]) => mockLearningSession(...args),
    readBody: (...args: unknown[]) => mockReadBody(...args),
    LearningError,
    learningFailure: (error: unknown) => {
      const status = error instanceof LearningError ? error.status : 500;
      const message = error instanceof Error ? error.message : 'Internal server error';
      return Response.json({ success: false, error: message }, { status });
    },
    boardContext: vi.fn(),
    preview: vi.fn(),
    uuid: (value: unknown) => String(value),
    activateTopic: vi.fn(),
  };
});

vi.mock('@/lib/horizon/service', () => ({
  getDefaultLearningPathsData: vi.fn(),
}));

import { POST } from './route';

const ENDPOINT = 'http://localhost/api/horizon/learning-paths';

function jsonRequest(body: unknown): Request {
  return new Request(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function aiModules(): Array<Record<string, unknown>> {
  return [
    {
      title: 'Modul Satu',
      description: 'Deskripsi modul satu.',
      durationLabel: '45 Menit Refleksi',
      prerequisiteLabel: 'Prasyarat: -',
      waitingLabel: 'Menunggu modul sebelumnya',
      subtopics: ['Sub topik pertama'],
      checklist: [{ text: 'Langkah pertama' }],
    },
    {
      title: 'Modul Dua',
      description: 'Deskripsi modul dua.',
      durationLabel: '60 Menit Proyek',
      prerequisiteLabel: 'Prasyarat: Selesaikan Modul 01',
      waitingLabel: 'Menunggu Modul 01 selesai',
      checklist: [{ text: 'Langkah proyek' }],
    },
    {
      title: 'Modul Tiga',
      description: 'Deskripsi modul tiga.',
      durationLabel: '20 Menit Kuis',
      prerequisiteLabel: 'Prasyarat: Selesaikan Modul 02',
      waitingLabel: 'Menunggu verifikasi Aksi Nyata',
      checklist: [{ text: 'Langkah evaluasi' }],
    },
  ];
}

let insertedPayloads: Array<Record<string, unknown>> = [];

beforeEach(() => {
  vi.clearAllMocks();
  insertedPayloads = [];
  mockLearningSession.mockResolvedValue({
    learnerId: 'learner-1',
    db: {
      from: () => ({
        insert: (payload: Record<string, unknown>) => {
          insertedPayloads.push(payload);
          return {
            select: () => ({
              single: async () => ({
                data: { id: 'topic-1', title: payload.title },
                error: null,
              }),
            }),
          };
        },
      }),
    },
  });
});

describe('POST /api/horizon/learning-paths', () => {
  it('menyimpan metadata modul AI (duration, prerequisite, waiting)', async () => {
    mockReadBody.mockResolvedValue({ title: 'Belajar Rust', aiModules: aiModules() });

    const response = await POST(jsonRequest({}));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.success).toBe(true);
    const stored = insertedPayloads[0].ai_modules as Array<Record<string, unknown>>;
    expect(stored).toHaveLength(3);
    expect(stored[0].durationLabel).toBe('45 Menit Refleksi');
    expect(stored[1].prerequisiteLabel).toBe('Prasyarat: Selesaikan Modul 01');
    expect(stored[1].waitingLabel).toBe('Menunggu Modul 01 selesai');
    expect(stored[2].prerequisiteLabel).toBe('Prasyarat: Selesaikan Modul 02');
  });

  it('membersihkan dan membatasi metadata modul yang tidak valid', async () => {
    const modules = aiModules();
    modules[0].durationLabel = '  45\u202E Menit\u0007 Refleksi  ';
    modules[0].prerequisiteLabel = 123;
    modules[1].waitingLabel = 'x'.repeat(250);

    mockReadBody.mockResolvedValue({ title: 'Belajar Rust', aiModules: modules });

    const response = await POST(jsonRequest({}));

    expect(response.status).toBe(201);
    const stored = insertedPayloads[0].ai_modules as Array<Record<string, unknown>>;
    expect(stored[0].durationLabel).toBe('45 Menit Refleksi');
    expect(stored[0].prerequisiteLabel).toBeUndefined();
    expect(stored[1].waitingLabel).toBe('x'.repeat(200));
    expect(stored[1].prerequisiteLabel).toBe('Prasyarat: Selesaikan Modul 01');
  });

  it('menolak aiModules yang jumlahnya bukan tiga tanpa menyimpan', async () => {
    mockReadBody.mockResolvedValue({ title: 'Belajar Rust', aiModules: aiModules().slice(0, 2) });

    const response = await POST(jsonRequest({}));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error).toContain('tiga modul');
    expect(insertedPayloads).toHaveLength(0);
  });
});

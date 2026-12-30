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

import { DELETE, POST } from './route';

const ENDPOINT = 'http://localhost/api/horizon/learning-paths';

function makeDeleteDb(opts: {
  missionIds?: string[];
  failTable?: string;
  deletedTopics?: boolean;
} = {}) {
  const calls: string[] = [];
  const db = {
    from: (table: string) => {
      let op = '';
      let selectCalled = false;
      const result = () => {
        if (opts.failTable === table) {
          return { data: null, error: { message: `boom ${table}` } };
        }
        if (table === 'missions' && op === 'select') {
          return {
            data: (opts.missionIds ?? []).map((id) => ({ id })),
            error: null,
          };
        }
        if (table === 'topics' && op === 'delete') {
          return {
            data: opts.deletedTopics === false ? [] : [{ id: 'topic-1' }],
            error: null,
          };
        }
        return { data: null, error: null };
      };
      const builder: Record<string, unknown> = {
        select: () => {
          selectCalled = true;
          if (!op) op = 'select';
          return builder;
        },
        update: () => {
          op = 'update';
          calls.push(`update:${table}`);
          return builder;
        },
        delete: () => {
          op = 'delete';
          calls.push(`delete:${table}`);
          return builder;
        },
        eq: () => builder,
        in: () => builder,
        then: (
          resolve: (value: unknown) => unknown,
          reject?: (error: unknown) => unknown
        ) => Promise.resolve(result()).then(resolve, reject),
      };
      void selectCalled;
      return builder;
    },
  };
  return { db, calls };
}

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

describe('DELETE /api/horizon/learning-paths (hard delete)', () => {
  function deleteRequest(): Request {
    return new Request(`${ENDPOINT}?topicId=topic-1&hard=true`, {
      method: 'DELETE',
    });
  }

  it('menghapus child yang memblokir FK lebih dulu sebelum topik', async () => {
    const { db, calls } = makeDeleteDb({ missionIds: ['mission-1'] });
    mockLearningSession.mockResolvedValue({ learnerId: 'learner-1', db });

    const response = await DELETE(deleteRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(calls).toEqual([
      'update:missions',
      'delete:deals',
      'delete:nglakoni_uploads',
      'delete:nglakoni_xp_ledger',
      'delete:proof_attempts',
      'delete:module_evaluations',
      'delete:recall_items',
      'delete:missions',
      'delete:topics',
    ]);
  });

  it('tidak mengembalikan 200 palsu saat delete DB gagal', async () => {
    const { db, calls } = makeDeleteDb({
      missionIds: ['mission-1'],
      failTable: 'deals',
    });
    mockLearningSession.mockResolvedValue({ learnerId: 'learner-1', db });

    const response = await DELETE(deleteRequest());
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.success).toBe(false);
    expect(calls).not.toContain('delete:topics');
  });

  it('mengembalikan 404 bila topik tidak terhapus', async () => {
    const { db } = makeDeleteDb({ deletedTopics: false });
    mockLearningSession.mockResolvedValue({ learnerId: 'learner-1', db });

    const response = await DELETE(deleteRequest());
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body.success).toBe(false);
  });
});

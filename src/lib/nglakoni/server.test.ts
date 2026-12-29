import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ create: vi.fn(), admin: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.create }));
vi.mock('@/lib/supabase/admin', () => ({ supabaseAdmin: mocks.admin }));
import {
  boardContext,
  command,
  learningSession,
  proofGallery,
  submitProjectLink,
  submitStoredUpload,
  uuid,
  type LearningSession,
} from './server';

beforeEach(() => vi.clearAllMocks());
describe('learner authorization', () => {
  it('rejects missing auth before opening privileged DB', async () => {
    mocks.create.mockResolvedValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) } });
    await expect(learningSession()).rejects.toMatchObject({ status: 401 });
    expect(mocks.admin).not.toHaveBeenCalled();
  });
  it('rejects cross-origin mutations before looking up identity', async () => {
    await expect(learningSession(new Request('https://app.test/api/horizon/proof', { method: 'POST', headers: { origin: 'https://other.test' } }))).rejects.toMatchObject({ status: 403 });
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it('auto-provisions learner identity if no link exists yet', async () => {
    mocks.create.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'auth-a', email: 'test@example.com' } }, error: null }) },
      from: vi.fn().mockReturnValue({}),
    });

    mocks.admin.mockReturnValue({
      from: vi.fn().mockImplementation((table: string) => {
        const chain: Record<string, unknown> = {};
        chain.select = vi.fn().mockReturnValue(chain);
        chain.eq = vi.fn().mockReturnValue(chain);
        chain.is = vi.fn().mockReturnValue(chain);
        chain.order = vi.fn().mockReturnValue(chain);
        chain.limit = vi.fn().mockReturnValue(chain);
        chain.insert = vi.fn().mockReturnValue(chain);
        chain.upsert = vi.fn().mockResolvedValue({ error: null });
        if (table === 'learner_auth_links') {
          chain.maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
        } else if (table === 'learners') {
          chain.single = vi.fn().mockResolvedValue({ data: { id: 'new-learner-id' }, error: null });
        } else if (table === 'profiles') {
          chain.maybeSingle = vi.fn().mockResolvedValue({ data: { account_id: 'acc-1', account_role: 'owner' }, error: null });
        } else if (table === 'accounts') {
          chain.single = vi.fn().mockResolvedValue({ data: { id: 'acc-1' }, error: null });
          chain.maybeSingle = vi.fn().mockResolvedValue({ data: { id: 'acc-1' }, error: null });
        }
        return chain;
      }),
    });

    const session = await learningSession();
    expect(session.learnerId).toBe('new-learner-id');
    expect(session.accountId).toBe('acc-1');
    expect(mocks.admin).toHaveBeenCalled();
  });
  it('rejects invalid UUIDs instead of choosing another record', () => {
    for (const value of ['', 'default-learner', null, 'x&topicId=other']) expect(() => uuid(value)).toThrow();
  });
  it('maps DB conflicts to errors, never success fallbacks', async () => {
    const session = { userId: 'a', db: { rpc: vi.fn().mockResolvedValue({ error: { code: '40001', message: 'Stale version' } }) } } as unknown as LearningSession;
    await expect(command(session, 'proof-answer')).rejects.toMatchObject({ status: 409 });
  });
  it('does not commit an upload if file signature is wrong', async () => {
    const chain = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: { storage_path: 'learner/mission/upload', byte_size: 6, mime_type: 'image/png', proof_id: null }, error: null }) };
    chain.select.mockReturnValue(chain); chain.eq.mockReturnValue(chain);
    const rpc = vi.fn();
    const session = { learnerId: 'learner', db: { from: vi.fn().mockReturnValue(chain), rpc, storage: { from: vi.fn().mockReturnValue({ download: vi.fn().mockResolvedValue({ data: new Blob(['notpng']), error: null }) }) } } } as unknown as LearningSession;
    await expect(submitStoredUpload(session, '00000000-0000-0000-0000-000000000001')).rejects.toMatchObject({ status: 422 });
    expect(rpc).not.toHaveBeenCalled();
  });
  it('commits a valid PDF upload when magic bytes match metadata', async () => {
    const chain = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: { storage_path: 'learner/mission/upload', byte_size: 9, mime_type: 'application/pdf', proof_id: null }, error: null }) };
    chain.select.mockReturnValue(chain); chain.eq.mockReturnValue(chain);
    const rpc = vi.fn().mockResolvedValue({ data: { id: 'proof-1' }, error: null });
    const pdf = new Blob([new TextEncoder().encode('%PDF-1.7\n')], { type: 'application/pdf' });
    const session = { learnerId: 'learner', db: { from: vi.fn().mockReturnValue(chain), rpc, storage: { from: vi.fn().mockReturnValue({ download: vi.fn().mockResolvedValue({ data: pdf, error: null }) }) } } } as unknown as LearningSession;
    await expect(submitStoredUpload(session, '00000000-0000-0000-0000-000000000001')).resolves.toEqual({ id: 'proof-1' });
    expect(rpc).toHaveBeenCalledWith('nglakoni_command', expect.objectContaining({ p_action: 'submit' }));
  });
  it('rejects unsafe project links before calling the database', async () => {
    const rpc = vi.fn();
    const session = { userId: 'user-1', learnerId: 'learner-1', db: { rpc } } as unknown as LearningSession;
    await expect(submitProjectLink(session, '00000000-0000-0000-0000-000000000001', 'http://127.0.0.1/x')).rejects.toMatchObject({ status: 422 });
    await expect(submitProjectLink(session, '00000000-0000-0000-0000-000000000001', 'javascript:alert(1)')).rejects.toMatchObject({ status: 422 });
    expect(rpc).not.toHaveBeenCalled();
  });
  it('submits a normalized project link in evidence mode', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: 'proof-link' }, error: null });
    const session = { userId: 'user-1', learnerId: 'learner-1', db: { rpc } } as unknown as LearningSession;
    await submitProjectLink(session, '00000000-0000-0000-0000-000000000001', '  https://example.com/proyek  ');
    expect(rpc).toHaveBeenCalledWith('nglakoni_command', {
      p_user: 'user-1',
      p_action: 'submit-link',
      p_data: {
        missionId: '00000000-0000-0000-0000-000000000001',
        projectUrl: 'https://example.com/proyek',
      },
    });
  });
});

describe('boardContext reflection evidence', () => {
  const topicId = '00000000-0000-0000-0000-000000000010';

  function makeSession(
    reflections: Array<{ id: string; reflection_notes: string }>,
    overrides: Record<string, unknown> = {}
  ) {
    const topic = { id: topicId, title: 'Topik', ai_modules: [] };
    const evalRow = { id: 'eval-1', status: 'passed', content_hash: 'hash-1' };
    const raw = {
      topic,
      modulePassed: true,
      moduleAttempt: evalRow,
      reflection: reflections[0] ?? null,
      proof: null,
      mission: null,
      deal: null,
      ...overrides,
    };
    const from = vi.fn((table: string) => {
      const result =
        table === 'topics'
          ? { data: topic, error: null }
          : table === 'module_evaluations'
            ? { data: evalRow, error: null }
            : table === 'reflections'
              ? { data: reflections, error: null }
              : { data: null, error: null };
      const chain: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'order', 'limit']) chain[method] = () => chain;
      chain.maybeSingle = () => Promise.resolve(result);
      chain.then = (resolve: (v: typeof result) => unknown) => Promise.resolve(result).then(resolve);
      return chain;
    });
    const rpc = vi.fn((name: string) =>
      Promise.resolve(name === 'nglakoni_module_hash' ? { data: 'hash-1', error: null } : { data: raw, error: null })
    );
    return { learnerId: 'learner-1', db: { from, rpc } } as unknown as LearningSession;
  }

  it('ignores metadata-only placeholder and finds genuine topic reflection', async () => {
    const session = makeSession([
      { id: 'placeholder', reflection_notes: '[Refleksi Metadata] Refleksi materi dan persiapan eksekusi karya fisik.' },
      { id: 'genuine', reflection_notes: 'Refleksi asli saya tentang topik ini.' },
    ]);
    const context = await boardContext(session, topicId);
    expect(context.reflection?.id).toBe('genuine');
    expect(context.completedSteps).toContain(2);
    expect(context.canUpload).toBe(true);
  });

  it('does not count metadata-only placeholder or Zen quiz essay as reflection', async () => {
    const session = makeSession([
      { id: 'metadata', reflection_notes: '[Refleksi Metadata] Refleksi materi dan persiapan eksekusi karya fisik.' },
      { id: 'quiz', reflection_notes: '[Refleksi Kuis Zen Focus] Jawaban esai kuis.' },
    ]);
    const context = await boardContext(session, topicId);
    expect(context.reflection).toBeNull();
    expect(context.completedSteps).not.toContain(2);
    expect(context.canUpload).toBe(false);
  });

  it('exposes evidenceProgress that ignores module and reflection gates', async () => {
    const session = makeSession([], {
      modulePassed: false,
      moduleAttempt: null,
      mission: { id: 'mission-ready', title: 'Topik', status: 'in_progress' },
    });
    const context = await boardContext(session, topicId);
    expect(context.canUpload).toBe(false);
    expect(context.evidenceProgress).toMatchObject({ canUpload: true, currentStep: 3, completedSteps: [1, 2] });
  });
});

describe('proofGallery', () => {
  it('includes link and PDF evidence without requiring storage_path for links', async () => {
    const missionId = '00000000-0000-0000-0000-000000000020';
    const linkProofId = '00000000-0000-0000-0000-000000000021';
    const pdfProofId = '00000000-0000-0000-0000-000000000022';
    const rows = [
      {
        id: linkProofId,
        mission_id: missionId,
        version: 1,
        status: 'verified',
        storage_path: null,
        verifier_version: 'nglakoni-v1',
        socratic_question: null,
        socratic_answer: null,
        rejection_reason: null,
        created_at: '2026-12-29T00:00:00.000Z',
        media_type: 'link',
        media_url: 'https://example.com/proyek',
        evidence_kind: 'link',
        source_url: 'https://example.com/proyek',
        verification_mode: 'evidence',
        rubric_evaluation: { observations: 'Proyek relevan.' },
      },
      {
        id: pdfProofId,
        mission_id: missionId,
        version: 1,
        status: 'verified',
        storage_path: 'learner-1/mission/file',
        verifier_version: 'nglakoni-v1',
        socratic_question: null,
        socratic_answer: null,
        rejection_reason: null,
        created_at: '2026-12-29T00:00:00.000Z',
        media_type: 'pdf',
        media_url: 'learner-1/mission/file',
        evidence_kind: 'pdf',
        source_url: null,
        verification_mode: 'evidence',
        rubric_evaluation: { observations: 'Dokumen lengkap.' },
      },
    ];

    const missionsData = [
      { id: missionId, title: 'Misi Proyek', topic_id: 'topic-1', active_proof_id: linkProofId },
      { id: '00000000-0000-0000-0000-000000000023', title: 'Misi Dokumen', topic_id: 'topic-1', active_proof_id: pdfProofId },
    ];
    const missionsChain: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'not']) missionsChain[method] = () => missionsChain;
    missionsChain.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: missionsData, error: null }).then(resolve);

    const proofsChain: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'in', 'order']) proofsChain[method] = () => proofsChain;
    proofsChain.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve);

    const legacyChain: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'or']) legacyChain[method] = () => legacyChain;
    legacyChain.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve);

    let proofTableCalls = 0;
    const from = vi.fn((table: string) => {
      if (table === 'missions') return missionsChain;
      if (table === 'proof_attempts') return ++proofTableCalls === 1 ? proofsChain : legacyChain;
      return legacyChain;
    });
    const storage = {
      from: vi.fn().mockReturnValue({
        createSignedUrl: vi.fn().mockResolvedValue({ data: { signedUrl: 'https://signed.example/pdf' }, error: null }),
      }),
    };
    const session = { learnerId: 'learner-1', db: { from, storage } } as unknown as LearningSession;

    const { gallery } = await proofGallery(session);
    const linkItem = gallery.find((item) => item.id === linkProofId);
    const pdfItem = gallery.find((item) => item.id === pdfProofId);
    expect(linkItem).toMatchObject({
      evidenceKind: 'link',
      sourceUrl: 'https://example.com/proyek',
      insightText: 'Proyek relevan.',
    });
    expect(linkItem?.imageUrl).toBeUndefined();
    expect(pdfItem).toMatchObject({ evidenceKind: 'pdf', fileUrl: 'https://signed.example/pdf' });
  });
});

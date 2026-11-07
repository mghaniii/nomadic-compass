import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ create: vi.fn(), admin: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.create }));
vi.mock('@/lib/supabase/admin', () => ({ supabaseAdmin: mocks.admin }));
import { command, learningSession, submitStoredUpload, uuid, type LearningSession } from './server';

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
});

import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockCreateUser, mockGetUser, mockUpdateUser } = vi.hoisted(() => {
  const mockCreateUser = vi.fn().mockResolvedValue({
    data: { user: { id: 'mock-auth-user-999', email: 'wa-user@internal' } },
    error: null,
  });
  const mockUpdateUser = vi.fn().mockResolvedValue({
    data: { user: { id: 'mock-auth-user-999' } },
    error: null,
  });
  const mockGetUser = vi.fn().mockResolvedValue({
    data: { user: null },
    error: null,
  });
  return { mockCreateUser, mockGetUser, mockUpdateUser };
});

const mockDbState = {
  learners: [] as any[],
  identities: [] as any[],
  links: [] as any[],
};

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn().mockReturnValue({
    auth: {
      admin: {
        createUser: mockCreateUser,
        updateUserById: mockUpdateUser,
      },
    },
    from: vi.fn().mockImplementation((table: string) => {
      if (table === 'whatsapp_identities') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockImplementation(() =>
                Promise.resolve({ data: mockDbState.identities[0] || null, error: null })
              ),
            }),
          }),
          insert: vi.fn().mockImplementation((payload: any) => {
            mockDbState.identities.push(payload);
            return Promise.resolve({ data: payload, error: null });
          }),
        };
      }
      if (table === 'learners') {
        return {
          insert: vi.fn().mockImplementation((payload: any) => {
            const newLearner = { id: 'mock-learner-123', ...payload };
            mockDbState.learners.push(newLearner);
            return {
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({ data: newLearner, error: null }),
              }),
            };
          }),
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        };
      }
      if (table === 'learner_auth_links') {
        return {
          upsert: vi.fn().mockImplementation((payload: any) => {
            mockDbState.links.push(payload);
            return Promise.resolve({ data: payload, error: null });
          }),
        };
      }
      return {
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      };
    }),
    channel: vi.fn().mockReturnValue({
      send: vi.fn().mockResolvedValue('ok'),
    }),
  }),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: {
      getUser: mockGetUser,
    },
  }),
}));

describe('POST /api/auth/wa-challenge/direct-link', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDbState.learners = [];
    mockDbState.identities = [];
    mockDbState.links = [];
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-role-key';
  });

  it('menolak request jika nomor telepon kosong atau terlalu pendek', async () => {
    const { POST } = await import('./route');
    const req = new Request('http://localhost:3000/api/auth/wa-challenge/direct-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phoneNumber: '123' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBeDefined();
  });

  it('berhasil menormalkan nomor telepon lokal (0812...) dan menautkan profil pembelajar', async () => {
    const { POST } = await import('./route');
    const req = new Request('http://localhost:3000/api/auth/wa-challenge/direct-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phoneNumber: '0812-3456-7890',
        displayName: 'Ahmad Fauzi',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.success).toBe(true);
    expect(json.phoneNumber).toBe('+6281234567890');
    expect(json.displayName).toBe('Ahmad Fauzi');
    expect(json.learnerId).toBe('mock-learner-123');

    // Verifikasi tersimpan di tabel
    expect(mockDbState.learners).toHaveLength(1);
    expect(mockDbState.learners[0].display_name).toBe('Ahmad Fauzi');
    expect(mockDbState.identities).toHaveLength(1);
    expect(mockDbState.identities[0].phone_number).toBe('+6281234567890');
    expect(mockDbState.links).toHaveLength(1);
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockCreateUser, mockGetUser } = vi.hoisted(() => {
  const mockCreateUser = vi.fn().mockResolvedValue({
    data: { user: { id: 'mock-anon-user-123', email: 'anon@internal' } },
    error: null,
  });
  const mockGetUser = vi.fn().mockResolvedValue({
    data: { user: null },
    error: null,
  });
  return { mockCreateUser, mockGetUser };
});

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn().mockReturnValue({
    auth: {
      admin: {
        createUser: mockCreateUser,
      },
    },
  }),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: {
      getUser: mockGetUser,
    },
  }),
}));

vi.mock('@/lib/auth/wa-challenge', () => ({
  createLoginChallenge: vi.fn().mockResolvedValue({
    challengeId: 'mock-challenge-uuid',
    rawToken: '1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
    tokenHash: 'fedcba0987654321fedcba0987654321fedcba0987654321fedcba0987654321',
    expiresAt: '2026-09-13T12:00:00.000Z',
    deepLinkUrl: 'https://wa.me/6281289412094?text=AUTH%201234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
    qrPayload: 'https://wa.me/6281289412094?text=AUTH%201234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
  }),
  getChallengeStatus: vi.fn().mockImplementation((_client, challengeId) => {
    if (challengeId === 'valid-id') {
      return Promise.resolve({
        status: 'pending',
        isExpired: false,
        challenge: { id: 'valid-id', status: 'pending' },
      });
    }
    return Promise.resolve({
      status: 'cancelled',
      isExpired: false,
      challenge: null,
    });
  }),
}));

import { POST, GET } from './route';
import { createLoginChallenge, getChallengeStatus } from '@/lib/auth/wa-challenge';

describe('WA Login Challenge API Route (/api/auth/wa-challenge)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-role-key';
  });

  describe('POST /api/auth/wa-challenge', () => {
    it('creates challenge with anonymous user when no session exists', async () => {
      mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });

      const req = new Request('http://localhost:3000/api/auth/wa-challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.challengeId).toBe('mock-challenge-uuid');
      expect(data.sessionCode).toBe('AUTH-SGP-12345');
      expect(data.shortCode).toBe('12345');
      expect(data.displayPayload).toBe('#AUTH_NOMADIC_HANDSHAKE_12345');
      expect(data.payloadCommand).toContain('1234567890abcdef');
      expect(data.sessionCredentials).toBeDefined();
      expect(data.sessionCredentials.email).toContain('@nomadic-compass.internal');
      expect(createLoginChallenge).toHaveBeenCalledWith(
        expect.anything(),
        'mock-anon-user-123',
        expect.objectContaining({ ttlMinutes: 5 })
      );
    });

    it('reuses existing authenticated user ID without creating anon user', async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: 'authenticated-user-999' } },
        error: null,
      });

      const req = new Request('http://localhost:3000/api/auth/wa-challenge', {
        method: 'POST',
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.authUserId).toBe('authenticated-user-999');
      expect(data.sessionCredentials).toBeNull();
      expect(mockCreateUser).not.toHaveBeenCalled();
      expect(createLoginChallenge).toHaveBeenCalledWith(
        expect.anything(),
        'authenticated-user-999',
        expect.anything()
      );
    });

    it('handles custom bot phone number from request body', async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: 'test-user-id' } },
        error: null,
      });

      const req = new Request('http://localhost:3000/api/auth/wa-challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ botPhoneNumber: '+628999888777' }),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(createLoginChallenge).toHaveBeenCalledWith(
        expect.anything(),
        'test-user-id',
        expect.objectContaining({ botPhoneNumber: '+628999888777' })
      );
    });
  });

  describe('GET /api/auth/wa-challenge', () => {
    it('returns 400 when challenge id is missing', async () => {
      const req = new Request('http://localhost:3000/api/auth/wa-challenge', {
        method: 'GET',
      });

      const res = await GET(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.error).toContain('Missing challenge id parameter');
    });

    it('returns challenge status for valid id', async () => {
      const req = new Request('http://localhost:3000/api/auth/wa-challenge?id=valid-id', {
        method: 'GET',
      });

      const res = await GET(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.status).toBe('pending');
      expect(data.isExpired).toBe(false);
      expect(getChallengeStatus).toHaveBeenCalledWith(expect.anything(), 'valid-id');
    });
  });
});

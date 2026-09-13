import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  generateChallengeToken,
  hashChallengeToken,
  parseChallengeTokenFromMessage,
  createLoginChallenge,
  verifyAndConsumeChallenge,
  getChallengeStatus,
  findOrCreateLearnerByPhone,
  handleInboundAuthChallenge,
} from './wa-challenge';

describe('WA Login Challenge Module (wa-challenge.ts)', () => {
  describe('generateChallengeToken & hashChallengeToken', () => {
    it('generates a 64-character hex token (256-bit cryptographic entropy)', () => {
      const token1 = generateChallengeToken();
      const token2 = generateChallengeToken();

      expect(token1).toHaveLength(64);
      expect(token2).toHaveLength(64);
      expect(/^[a-f0-9]{64}$/.test(token1)).toBe(true);
      expect(/^[a-f0-9]{64}$/.test(token2)).toBe(true);
      expect(token1).not.toBe(token2);
    });

    it('produces deterministic SHA-256 hash digest', () => {
      const token = 'a'.repeat(64);
      const hash1 = hashChallengeToken(token);
      const hash2 = hashChallengeToken(token);

      expect(hash1).toHaveLength(64);
      expect(hash1).toBe(hash2);
      expect(hash1).not.toBe(token);
    });
  });

  describe('parseChallengeTokenFromMessage', () => {
    const validHex = '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';

    it('extracts token from "AUTH <token>" uppercase format', () => {
      expect(parseChallengeTokenFromMessage(`AUTH ${validHex}`)).toBe(validHex);
    });

    it('extracts token from "auth <token>" lowercase format', () => {
      expect(parseChallengeTokenFromMessage(`auth ${validHex}`)).toBe(validHex);
    });

    it('extracts token from "/auth <token>" command format', () => {
      expect(parseChallengeTokenFromMessage(`/auth ${validHex}`)).toBe(validHex);
    });

    it('extracts token from bare 64-char hex string', () => {
      expect(parseChallengeTokenFromMessage(validHex)).toBe(validHex);
    });

    it('extracts token from "#AUTH_NOMADIC_HANDSHAKE_<token>" format', () => {
      expect(parseChallengeTokenFromMessage(`#AUTH_NOMADIC_HANDSHAKE_${validHex}`)).toBe(validHex);
      expect(parseChallengeTokenFromMessage(`#AUTH_NOMADIC_HANDSHAKE ${validHex}`)).toBe(validHex);
    });

    it('extracts token from "#AUTH <token>" format', () => {
      expect(parseChallengeTokenFromMessage(`#AUTH ${validHex}`)).toBe(validHex);
    });

    it('returns null for unrelated text messages', () => {
      expect(parseChallengeTokenFromMessage('Halo selamat pagi')).toBeNull();
      expect(parseChallengeTokenFromMessage('AUTH 12345')).toBeNull(); // too short
      expect(parseChallengeTokenFromMessage('')).toBeNull();
    });
  });

  describe('createLoginChallenge', () => {
    let mockSupabase: Partial<SupabaseClient>;
    let insertedPayload: Record<string, unknown> | null = null;

    beforeEach(() => {
      insertedPayload = null;
      mockSupabase = {
        from: vi.fn().mockImplementation((table: string) => {
          if (table === 'login_challenges') {
            return {
              insert: vi.fn().mockImplementation((payload: Record<string, unknown>) => {
                insertedPayload = payload;
                return {
                  select: vi.fn().mockReturnValue({
                    single: vi.fn().mockResolvedValue({
                      data: { id: 'test-challenge-uuid' },
                      error: null,
                    }),
                  }),
                };
              }),
            };
          }
          return {};
        }),
      };
    });

    it('creates challenge with hashed token only (never stores raw token)', async () => {
      const authUserId = 'user-auth-123';
      const result = await createLoginChallenge(
        mockSupabase as SupabaseClient,
        authUserId,
        { ttlMinutes: 5, botPhoneNumber: '6281234567890' }
      );

      expect(result.challengeId).toBe('test-challenge-uuid');
      expect(result.rawToken).toHaveLength(64);
      expect(result.tokenHash).toHaveLength(64);
      expect(result.tokenHash).toBe(hashChallengeToken(result.rawToken));
      expect(result.deepLinkUrl).toContain('https://wa.me/6281234567890?text=AUTH%20');

      // Verify the DB insert payload
      expect(insertedPayload).not.toBeNull();
      expect(insertedPayload!.auth_user_id).toBe(authUserId);
      expect(insertedPayload!.token_hash).toBe(result.tokenHash);
      expect(insertedPayload!.token_hash).not.toBe(result.rawToken);
      expect(insertedPayload!.status).toBe('pending');
      expect(insertedPayload!.invalid_attempts).toBe(0);

      const expiresTime = new Date(insertedPayload!.expires_at as string).getTime();
      expect(expiresTime).toBeGreaterThan(Date.now());
    });

    it('throws error if authUserId is missing', async () => {
      await expect(
        createLoginChallenge(mockSupabase as SupabaseClient, '')
      ).rejects.toThrow(/authUserId/);
    });
  });

  describe('verifyAndConsumeChallenge & Concurrency Guards', () => {
    let mockSupabase: Partial<SupabaseClient>;
    let channelSendMock: ReturnType<typeof vi.fn>;
    let upsertMock: ReturnType<typeof vi.fn>;

    const validRawToken = '11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff';
    const validHash = hashChallengeToken(validRawToken);
    const mockChallengeRecord = {
      id: 'challenge-uuid-1',
      auth_user_id: 'auth-user-999',
      token_hash: validHash,
      status: 'pending',
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      invalid_attempts: 0,
      created_at: new Date().toISOString(),
    };

    beforeEach(() => {
      channelSendMock = vi.fn().mockResolvedValue({ status: 'ok' });
      upsertMock = vi.fn().mockResolvedValue({ error: null });

      mockSupabase = {
        from: vi.fn().mockImplementation((table: string) => {
          if (table === 'login_challenges') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { ...mockChallengeRecord },
                    error: null,
                  }),
                }),
              }),
              update: vi.fn().mockImplementation((updateData: Record<string, unknown>) => ({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    select: vi.fn().mockReturnValue({
                      maybeSingle: vi.fn().mockResolvedValue({
                        data: { ...mockChallengeRecord, ...updateData },
                        error: null,
                      }),
                    }),
                  }),
                }),
              })),
            };
          }
          if (table === 'learner_auth_links') {
            return {
              upsert: upsertMock,
            };
          }
          return {};
        }),
        channel: vi.fn().mockReturnValue({
          send: channelSendMock,
        }),
      };
    });

    it('successfully consumes valid pending challenge and links learner', async () => {
      const learnerId = 'learner-uuid-456';
      const result = await verifyAndConsumeChallenge(
        mockSupabase as SupabaseClient,
        validRawToken,
        learnerId
      );

      expect(result.success).toBe(true);
      expect(result.authUserId).toBe('auth-user-999');
      expect(result.learnerId).toBe(learnerId);
      expect(result.challenge?.status).toBe('consumed');

      // Verify learner_auth_links upsert
      expect(upsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          auth_user_id: 'auth-user-999',
          learner_id: learnerId,
        }),
        { onConflict: 'auth_user_id,learner_id' }
      );

      // Verify Realtime broadcast was sent to unlock the browser
      expect(channelSendMock).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'broadcast',
          event: 'challenge_verified',
          payload: expect.objectContaining({
            challengeId: 'challenge-uuid-1',
            authUserId: 'auth-user-999',
            learnerId,
          }),
        })
      );
    });

    it('rejects when challenge is not found', async () => {
      mockSupabase.from = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        }),
      });

      const result = await verifyAndConsumeChallenge(
        mockSupabase as SupabaseClient,
        'non-existent-raw-token',
        'learner-123'
      );

      expect(result.success).toBe(false);
      expect(result.reason).toBe('challenge_not_found');
    });

    it('rejects when challenge is expired', async () => {
      const expiredChallenge = {
        ...mockChallengeRecord,
        expires_at: new Date(Date.now() - 1000).toISOString(),
      };

      const updateMock = vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ error: null }),
        }),
      });

      mockSupabase.from = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: expiredChallenge, error: null }),
          }),
        }),
        update: updateMock,
      });

      const result = await verifyAndConsumeChallenge(
        mockSupabase as SupabaseClient,
        validRawToken,
        'learner-123'
      );

      expect(result.success).toBe(false);
      expect(result.reason).toBe('challenge_expired');
    });

    it('rejects duplicate consumption (DEMO-02: Same Login Challenge Twice)', async () => {
      const alreadyConsumed = {
        ...mockChallengeRecord,
        status: 'consumed',
      };

      mockSupabase.from = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: alreadyConsumed, error: null }),
          }),
        }),
      });

      const result = await verifyAndConsumeChallenge(
        mockSupabase as SupabaseClient,
        validRawToken,
        'learner-123'
      );

      expect(result.success).toBe(false);
      expect(result.reason).toBe('challenge_already_used');
      expect(upsertMock).not.toHaveBeenCalled();
    });
  });

  describe('getChallengeStatus', () => {
    it('returns expired if challenge is past its expires_at timestamp', async () => {
      const mockSupabase = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 'c1',
                  status: 'pending',
                  expires_at: new Date(Date.now() - 5000).toISOString(),
                },
                error: null,
              }),
            }),
          }),
        }),
      } as unknown as SupabaseClient;

      const res = await getChallengeStatus(mockSupabase, 'c1');
      expect(res.status).toBe('expired');
      expect(res.isExpired).toBe(true);
    });
  });

  describe('findOrCreateLearnerByPhone', () => {
    it('returns existing learner when whatsapp identity is already registered', async () => {
      const mockSupabase = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { learner_id: 'existing-learner-id' },
                error: null,
              }),
            }),
          }),
        }),
      } as unknown as SupabaseClient;

      const result = await findOrCreateLearnerByPhone(mockSupabase, '6281234567890');
      expect(result.learnerId).toBe('existing-learner-id');
      expect(result.isNew).toBe(false);
    });

    it('creates new learner and whatsapp identity when phone number is first seen', async () => {
      const insertLearnerMock = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: { id: 'new-learner-id' },
            error: null,
          }),
        }),
      });

      const insertIdentityMock = vi.fn().mockResolvedValue({ error: null });

      const mockSupabase = {
        from: vi.fn().mockImplementation((table: string) => {
          if (table === 'whatsapp_identities') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                }),
              }),
              insert: insertIdentityMock,
            };
          }
          if (table === 'learners') {
            return {
              insert: insertLearnerMock,
            };
          }
          return {};
        }),
      } as unknown as SupabaseClient;

      const result = await findOrCreateLearnerByPhone(
        mockSupabase,
        '+62 812-3456-7890',
        'Budi Pembelajar'
      );

      expect(result.learnerId).toBe('new-learner-id');
      expect(result.isNew).toBe(true);
      expect(insertLearnerMock).toHaveBeenCalledWith(
        expect.objectContaining({
          display_name: 'Budi Pembelajar',
          persona_mode: 'sokratis',
        })
      );
    });
  });

  describe('handleInboundAuthChallenge', () => {
    it('ignores non-auth messages and returns handled: false', async () => {
      const mockSupabase = {} as SupabaseClient;
      const res = await handleInboundAuthChallenge(
        mockSupabase,
        '6281234567890',
        'Halo selamat siang'
      );
      expect(res.handled).toBe(false);
    });

    it('handles AUTH <token> and replies with success message when valid', async () => {
      const rawToken = 'aabbccddeeff00112233445566778899aabbccddeeff00112233445566778899';
      const tokenHash = hashChallengeToken(rawToken);

      const mockSupabase = {
        from: vi.fn().mockImplementation((table: string) => {
          if (table === 'whatsapp_identities') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { learner_id: 'learner-123' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'login_challenges') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: {
                      id: 'c-1',
                      auth_user_id: 'u-1',
                      token_hash: tokenHash,
                      status: 'pending',
                      expires_at: new Date(Date.now() + 60000).toISOString(),
                    },
                    error: null,
                  }),
                }),
              }),
              update: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    select: vi.fn().mockReturnValue({
                      maybeSingle: vi.fn().mockResolvedValue({
                        data: { id: 'c-1', status: 'consumed' },
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            };
          }
          if (table === 'learner_auth_links') {
            return {
              upsert: vi.fn().mockResolvedValue({ error: null }),
            };
          }
          return {};
        }),
        channel: vi.fn().mockReturnValue({
          send: vi.fn().mockResolvedValue({ status: 'ok' }),
        }),
      } as unknown as SupabaseClient;

      const res = await handleInboundAuthChallenge(
        mockSupabase,
        '6281234567890',
        `AUTH ${rawToken}`
      );

      expect(res.handled).toBe(true);
      expect(res.authUserId).toBe('u-1');
      expect(res.learnerId).toBe('learner-123');
      expect(res.replyText).toContain('Login Berhasil');
      expect(res.replyText).toContain('The Horizon');
    });

    it('replies with expired warning when token is past 5-minute TTL', async () => {
      const rawToken = '11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff';
      const tokenHash = hashChallengeToken(rawToken);

      const mockSupabase = {
        from: vi.fn().mockImplementation((table: string) => {
          if (table === 'whatsapp_identities') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { learner_id: 'learner-123' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'login_challenges') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: {
                      id: 'c-expired',
                      auth_user_id: 'u-1',
                      token_hash: tokenHash,
                      status: 'pending',
                      expires_at: new Date(Date.now() - 5000).toISOString(), // expired
                    },
                    error: null,
                  }),
                }),
              }),
              update: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockResolvedValue({ error: null }),
                }),
              }),
            };
          }
          return {};
        }),
      } as unknown as SupabaseClient;

      const res = await handleInboundAuthChallenge(
        mockSupabase,
        '6281234567890',
        `AUTH ${rawToken}`
      );

      expect(res.handled).toBe(true);
      expect(res.reason).toBe('challenge_expired');
      expect(res.replyText).toContain('Kedaluwarsa');
    });
  });
});

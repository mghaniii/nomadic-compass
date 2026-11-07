import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockInsert, mockFrom } = vi.hoisted(() => {
  const mockInsert = vi.fn().mockResolvedValue({ error: null });
  const createFluentQuery = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const q: any = {
      select: vi.fn().mockImplementation(() => q),
      insert: vi.fn().mockImplementation((val) => {
        mockInsert(val);
        return q;
      }),
      update: vi.fn().mockImplementation(() => q),
      delete: vi.fn().mockImplementation(() => q),
      eq: vi.fn().mockImplementation(() => q),
      like: vi.fn().mockImplementation(() => q),
      ilike: vi.fn().mockImplementation(() => q),
      in: vi.fn().mockImplementation(() => q),
      order: vi.fn().mockImplementation(() => q),
      limit: vi.fn().mockImplementation(() => q),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      then: (resolve: (val: unknown) => void) => Promise.resolve(resolve({ data: [], error: null })),
    };
    return q;
  };

  const mockFrom = vi.fn().mockImplementation((table: string) => {
    if (table === 'webhook_events') {
      return { insert: mockInsert };
    }
    return createFluentQuery();
  });
  return { mockInsert, mockFrom };
});

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn().mockReturnValue({
    from: mockFrom,
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
  }),
}));

vi.mock('@/lib/whatsapp/webhook-signature', () => ({
  verifyMetaWebhookSignature: vi.fn(),
}));

vi.mock('@/lib/durable-jobs/queue', () => ({
  enqueueJob: vi.fn().mockResolvedValue({ id: 'test-job-id' }),
}));

vi.mock('@/lib/whatsapp/inbound-message-processor', () => ({
  processInboundWebhook: vi.fn(),
}));

const { mockHandleInboundAuthChallenge, mockParseChallengeToken, mockSendTextMessage } = vi.hoisted(() => ({
  mockHandleInboundAuthChallenge: vi.fn(),
  mockParseChallengeToken: vi.fn().mockReturnValue(null),
  mockSendTextMessage: vi.fn().mockResolvedValue({ messageId: 'wamid.reply.1' }),
}));

vi.mock('@/lib/auth/wa-challenge', () => ({
  parseChallengeTokenFromMessage: mockParseChallengeToken,
  handleInboundAuthChallenge: mockHandleInboundAuthChallenge,
}));

vi.mock('@/lib/whatsapp/meta-api', () => ({
  sendTextMessage: mockSendTextMessage,
}));

vi.mock('@/lib/whatsapp/phone-utils', () => ({
  normalizePhone: vi.fn((phone: string) => phone),
}));

vi.mock('@/lib/durable-jobs/outbox', () => ({
  enqueueOutboxEvent: vi.fn().mockResolvedValue({ id: 'outbox-1' }),
}));

import { GET, POST } from './route';
import { verifyMetaWebhookSignature } from '@/lib/whatsapp/webhook-signature';
import { enqueueJob } from '@/lib/durable-jobs/queue';
import * as inboundProcessor from '@/lib/whatsapp/inbound-message-processor';
import { enqueueOutboxEvent } from '@/lib/durable-jobs/outbox';

describe('WhatsApp Webhook Route (/api/whatsapp/webhook)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.META_WA_VERIFY_TOKEN = 'my-secret-verify-token';
    process.env.META_APP_SECRET = 'my-app-secret';
  });

  describe('GET (Handshake Verification)', () => {
    it('verifies successfully using process.env.META_WA_VERIFY_TOKEN', async () => {
      const url = 'http://localhost:3000/api/whatsapp/webhook?hub.mode=subscribe&hub.challenge=11223344&hub.verify_token=my-secret-verify-token';
      const req = new Request(url, { method: 'GET' });

      const res = await GET(req);

      expect(res.status).toBe(200);
      const text = await res.text();
      expect(text).toBe('11223344');
    });

    it('rejects handshake with 403 when verify_token does not match', async () => {
      const url = 'http://localhost:3000/api/whatsapp/webhook?hub.mode=subscribe&hub.challenge=11223344&hub.verify_token=wrong-token';
      const req = new Request(url, { method: 'GET' });

      const res = await GET(req);

      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toBe('Verification token mismatch');
    });

    it('returns 400 when required parameters are missing', async () => {
      const url = 'http://localhost:3000/api/whatsapp/webhook?hub.mode=subscribe';
      const req = new Request(url, { method: 'GET' });

      const res = await GET(req);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toBe('Missing verification parameters');
    });
  });

  describe('POST (Inbound Message Ingestion)', () => {
    it('rejects POST with 401 if signature verification fails', async () => {
      vi.mocked(verifyMetaWebhookSignature).mockReturnValue(false);

      const req = new Request('http://localhost:3000/api/whatsapp/webhook', {
        method: 'POST',
        headers: {
          'x-hub-signature-256': 'sha256=invalid-signature',
        },
        body: JSON.stringify({ entry: [] }),
      });

      const res = await POST(req);

      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error).toBe('Invalid signature');
    });

    it('accepts valid POST, inserts to webhook_events, enqueues durable job, and returns 200 fast ACK', async () => {
      vi.mocked(verifyMetaWebhookSignature).mockReturnValue(true);

      const payload = {
        entry: [
          {
            changes: [
              {
                value: {
                  messaging_product: 'whatsapp',
                  metadata: {
                    phone_number_id: '123456789',
                    display_phone_number: '628123456789',
                  },
                  messages: [
                    {
                      id: 'wamid.HBgLMTIzNDU2Nzg5',
                      from: '628123456789',
                      timestamp: '1700000000',
                      type: 'text',
                      text: { body: 'Halo Nomadic Compass!' },
                    },
                  ],
                },
                field: 'messages',
              },
            ],
          },
        ],
      };

      const req = new Request('http://localhost:3000/api/whatsapp/webhook', {
        method: 'POST',
        headers: {
          'x-hub-signature-256': 'sha256=valid-signature',
        },
        body: JSON.stringify(payload),
      });

      const res = await POST(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.status).toBe('received');

      // Verify recorded in webhook_events
      expect(mockFrom).toHaveBeenCalledWith('webhook_events');
      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: 'meta',
          dedupe_key: 'meta:msg:wamid.HBgLMTIzNDU2Nzg5',
          provider_message_id: 'wamid.HBgLMTIzNDU2Nzg5',
          event_type: 'whatsapp_text',
          status: 'queued',
        })
      );

      // Verify enqueued into durable jobs
      expect(enqueueJob).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          queueName: 'whatsapp_inbound',
          taskType: 'process_inbound_webhook',
        })
      );
    });

    it('returns already_received 200 OK when duplicate event arrives (idempotency)', async () => {
      vi.mocked(verifyMetaWebhookSignature).mockReturnValue(true);
      mockInsert.mockResolvedValueOnce({
        error: { code: '23505', message: 'duplicate key value violates unique constraint' },
      });

      const payload = {
        entry: [
          {
            changes: [
              {
                value: {
                  messages: [{ id: 'wamid.DUPLICATE_ID', type: 'text', text: { body: 'Duplikat' } }],
                },
                field: 'messages',
              },
            ],
          },
        ],
      };

      const req = new Request('http://localhost:3000/api/whatsapp/webhook', {
        method: 'POST',
        headers: {
          'x-hub-signature-256': 'sha256=valid-signature',
        },
        body: JSON.stringify(payload),
      });

      const res = await POST(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.status).toBe('already_received');
    });

    it('processes status updates without error', async () => {
      vi.mocked(verifyMetaWebhookSignature).mockReturnValue(true);

      const payload = {
        entry: [
          {
            changes: [
              {
                value: {
                  messaging_product: 'whatsapp',
                  metadata: {
                    phone_number_id: '123456789',
                    display_phone_number: '628123456789',
                  },
                  statuses: [
                    {
                      id: 'wamid.HBgLMTIzNDU2Nzg5',
                      status: 'delivered',
                      timestamp: '1700000000',
                      recipient_id: '628123456789',
                    },
                  ],
                },
                field: 'messages',
              },
            ],
          },
        ],
      };

      const req = new Request('http://localhost:3000/api/whatsapp/webhook', {
        method: 'POST',
        headers: {
          'x-hub-signature-256': 'sha256=valid-signature',
        },
        body: JSON.stringify(payload),
      });

      const res = await POST(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.status).toBe('received');
    });

    it('delegates template lifecycle webhook changes to template handler', async () => {
      vi.mocked(verifyMetaWebhookSignature).mockReturnValue(true);

      const payload = {
        entry: [
          {
            changes: [
              {
                value: {
                  event: 'APPROVED',
                  message_template_id: 'tmpl_123',
                },
                field: 'message_template_status_update',
              },
            ],
          },
        ],
      };

      const req = new Request('http://localhost:3000/api/whatsapp/webhook', {
        method: 'POST',
        headers: {
          'x-hub-signature-256': 'sha256=valid-signature',
        },
        body: JSON.stringify(payload),
      });

      const res = await POST(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.status).toBe('received');
    });

    it('never processes the payload inline — the queue owns business logic', async () => {
      vi.mocked(verifyMetaWebhookSignature).mockReturnValue(true);

      const payload = {
        entry: [
          {
            changes: [
              {
                value: {
                  messaging_product: 'whatsapp',
                  metadata: { phone_number_id: '123456789', display_phone_number: '6281' },
                  contacts: [{ profile: { name: 'Test' }, wa_id: '6281' }],
                  messages: [
                    { id: 'wamid.NO_INLINE', from: '6281', timestamp: '1700000000', type: 'text', text: { body: 'hi' } },
                  ],
                },
                field: 'messages',
              },
            ],
          },
        ],
      };

      const req = new Request('http://localhost:3000/api/whatsapp/webhook', {
        method: 'POST',
        headers: { 'x-hub-signature-256': 'sha256=valid-signature' },
        body: JSON.stringify(payload),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      await new Promise((r) => setTimeout(r, 50));

      // The ingest layer must hand work to the queue, never run it here.
      expect(inboundProcessor.processInboundWebhook).not.toHaveBeenCalled();
      expect(enqueueJob).toHaveBeenCalled();
    });
  });

  describe('POST (Login Fast-Path)', () => {
    const authPayload = {
      entry: [
        {
          changes: [
            {
              value: {
                messaging_product: 'whatsapp',
                metadata: { phone_number_id: '123456789', display_phone_number: '6281' },
                contacts: [{ profile: { name: 'Test User' }, wa_id: '6281' }],
                messages: [
                  {
                    id: 'wamid.AUTH1',
                    from: '6289657531379',
                    timestamp: '1700000000',
                    type: 'text',
                    text: { body: 'AUTH a'.repeat(64) },
                  },
                ],
              },
              field: 'messages',
            },
          ],
        },
      ],
    };

    const postAuth = () =>
      new Request('http://localhost:3000/api/whatsapp/webhook', {
        method: 'POST',
        headers: { 'x-hub-signature-256': 'sha256=valid-signature' },
        body: JSON.stringify(authPayload),
      });

    beforeEach(() => {
      vi.mocked(verifyMetaWebhookSignature).mockReturnValue(true);
    });

    it('handles AUTH challenges inline (fast-path) and skips the queue', async () => {
      mockParseChallengeToken.mockReturnValue('a'.repeat(64));
      mockHandleInboundAuthChallenge.mockResolvedValue({
        handled: true,
        replyText: '✅ Login Berhasil!',
        authUserId: 'user-123',
        learnerId: 'learner-456',
      });

      const res = await POST(postAuth());

      expect(res.status).toBe(200);
      // Challenge processed inline, reply sent directly via Meta API.
      expect(mockHandleInboundAuthChallenge).toHaveBeenCalledWith(
        expect.anything(),
        '6289657531379',
        authPayload.entry[0].changes[0].value.messages[0].text.body,
        'Test User'
      );
      expect(mockSendTextMessage).toHaveBeenCalledWith({
        to: '6289657531379',
        text: '✅ Login Berhasil!',
        phoneNumberId: '123456789',
      });
      // Reply recorded as published so the outbox worker never re-sends it.
      expect(enqueueOutboxEvent).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ status: 'published' })
      );
      // Crucially, the queue must be bypassed for the real-time handshake.
      expect(enqueueJob).not.toHaveBeenCalled();
      expect(inboundProcessor.processInboundWebhook).not.toHaveBeenCalled();
    });

    it('still ACKs 200 and does not enqueue when the reply send fails (login already succeeded)', async () => {
      mockParseChallengeToken.mockReturnValue('a'.repeat(64));
      mockHandleInboundAuthChallenge.mockResolvedValue({
        handled: true,
        replyText: '✅ Login Berhasil!',
        authUserId: 'user-123',
      });
      mockSendTextMessage.mockRejectedValueOnce(new Error('Meta API 500'));

      const res = await POST(postAuth());

      expect(res.status).toBe(200);
      expect(mockHandleInboundAuthChallenge).toHaveBeenCalled();
      expect(enqueueJob).not.toHaveBeenCalled();
    });

    it('ACKs without queue re-processing when the fast-path throws, to prevent double reply', async () => {
      mockParseChallengeToken.mockReturnValue('a'.repeat(64));
      mockHandleInboundAuthChallenge.mockRejectedValue(new Error('DB connection lost'));

      const res = await POST(postAuth());

      expect(res.status).toBe(200);
      expect(mockSendTextMessage).not.toHaveBeenCalled();
      // Crucially: the AUTH message is NOT handed to the queue, because the
      // worker would re-run handleInboundAuthChallenge and send a second
      // WhatsApp reply (double-processing after a possibly-consumed challenge).
      expect(enqueueJob).not.toHaveBeenCalled();
      expect(inboundProcessor.processInboundWebhook).not.toHaveBeenCalled();
    });

    it('defers the reply to the outbox (pending) when the inline Meta send fails', async () => {
      mockParseChallengeToken.mockReturnValue('a'.repeat(64));
      mockHandleInboundAuthChallenge.mockResolvedValue({
        handled: true,
        replyText: '✅ Login Berhasil!',
        authUserId: 'user-123',
      });
      mockSendTextMessage.mockRejectedValueOnce(new Error('Meta API 500'));

      const res = await POST(postAuth());

      expect(res.status).toBe(200);
      expect(mockSendTextMessage).toHaveBeenCalled();
      // Login succeeded; the reply is queued for the outbox worker to retry.
      // Status 'pending' (not 'published') because the inline send failed.
      expect(enqueueOutboxEvent).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ status: 'pending', eventType: 'whatsapp.reply' })
      );
      expect(enqueueJob).not.toHaveBeenCalled();
    });

    it('routes non-AUTH text messages to the queue as usual', async () => {
      mockParseChallengeToken.mockReturnValue(null);
      const payload = JSON.parse(JSON.stringify(authPayload));
      payload.entry[0].changes[0].value.messages[0].text.body = 'Halo, saya mau bertanya';
      const req = new Request('http://localhost:3000/api/whatsapp/webhook', {
        method: 'POST',
        headers: { 'x-hub-signature-256': 'sha256=valid-signature' },
        body: JSON.stringify(payload),
      });

      const res = await POST(req);

      expect(res.status).toBe(200);
      expect(mockHandleInboundAuthChallenge).not.toHaveBeenCalled();
      expect(enqueueJob).toHaveBeenCalled();
    });
  });
});

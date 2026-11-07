import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

const mocks = vi.hoisted(() => ({
  readLearnerWhatsApp: vi.fn(),
  findExistingContact: vi.fn(),
}));

vi.mock('@/lib/horizon/wa-identity', () => ({
  readLearnerWhatsApp: mocks.readLearnerWhatsApp,
}));

vi.mock('@/lib/contacts/dedupe', () => ({
  findExistingContact: mocks.findExistingContact,
}));

import { mirrorDialogTurn, resolveLearnerConversationId } from './wa-conversation';

type Chain = Record<string, ReturnType<typeof vi.fn>>;

const LEARNER = { learnerId: 'learner-1', accountId: 'account-1' };

function conversationsChain(result: { data: unknown; error?: { message: string } | null }): Chain {
  const chain: Chain = {};
  for (const method of ['select', 'eq', 'order', 'limit']) {
    chain[method] = vi.fn(() => chain);
  }
  chain.maybeSingle = vi
    .fn()
    .mockResolvedValue({ data: result.data, error: result.error ?? null });
  return chain;
}

function adminWith(chain: Chain): SupabaseClient {
  return { from: vi.fn(() => chain) } as unknown as SupabaseClient;
}

function messagesAdmin(
  insertError: { message: string } | null,
  updateError: { message: string } | null
) {
  const insert = vi.fn().mockResolvedValue({ error: insertError });
  const eq = vi.fn().mockResolvedValue({ error: updateError });
  // Record every payload so assertions can inspect what we tried to persist
  // without re-reading `mock.calls` (and without an unused-param lint warning).
  const updates: Record<string, unknown>[] = [];
  const update = vi.fn((payload: Record<string, unknown>) => {
    updates.push(payload);
    return { eq };
  });
  const from = vi.fn((table: string) => {
    if (table === 'messages') return { insert };
    if (table === 'conversations') return { update };
    throw new Error(`Tabel tidak diduga: ${table}`);
  });
  return { admin: { from } as unknown as SupabaseClient, insert, update, updates };
}

const TURN = {
  accountId: 'account-1',
  conversationId: 'conv-9',
  learnerText: 'Jawaban learner di web',
  hermesText: 'Balasan Hermes',
};

describe('resolveLearnerConversationId', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('mengembalikan null ketika learner belum menautkan nomor WhatsApp', async () => {
    mocks.readLearnerWhatsApp.mockResolvedValue({ phoneNumber: null, verifiedAt: null });
    const from = vi.fn();

    const result = await resolveLearnerConversationId(
      { from } as unknown as SupabaseClient,
      LEARNER
    );

    expect(result).toBeNull();
    expect(mocks.findExistingContact).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  it('mengembalikan null ketika nomor learner belum punya kontak CRM', async () => {
    mocks.readLearnerWhatsApp.mockResolvedValue({
      phoneNumber: '+6281200000000',
      verifiedAt: null,
    });
    mocks.findExistingContact.mockResolvedValue(null);
    const chain = conversationsChain({ data: null });

    const result = await resolveLearnerConversationId(adminWith(chain), LEARNER);

    expect(result).toBeNull();
    expect(mocks.findExistingContact).toHaveBeenCalledWith(
      expect.anything(),
      'account-1',
      '+6281200000000'
    );
    expect(chain.select).not.toHaveBeenCalled();
  });

  it('mengembalikan null ketika kontak ada tetapi percakapan belum dibuat', async () => {
    mocks.readLearnerWhatsApp.mockResolvedValue({
      phoneNumber: '6281200000000',
      verifiedAt: null,
    });
    mocks.findExistingContact.mockResolvedValue({ id: 'contact-9', phone: '6281200000000' });
    const chain = conversationsChain({ data: null });

    const result = await resolveLearnerConversationId(adminWith(chain), LEARNER);

    expect(result).toBeNull();
    expect(chain.eq).toHaveBeenCalledWith('contact_id', 'contact-9');
  });

  it('mengembalikan id percakapan milik kontak learner, bukan percakapan lain di akun', async () => {
    mocks.readLearnerWhatsApp.mockResolvedValue({
      phoneNumber: '6281200000000',
      verifiedAt: null,
    });
    mocks.findExistingContact.mockResolvedValue({ id: 'contact-9', phone: '6281200000000' });
    const chain = conversationsChain({ data: { id: 'conv-9' } });

    const result = await resolveLearnerConversationId(adminWith(chain), LEARNER);

    expect(result).toBe('conv-9');
    expect(chain.eq).toHaveBeenCalledWith('account_id', 'account-1');
    expect(chain.eq).toHaveBeenCalledWith('contact_id', 'contact-9');
  });

  it('mengembalikan null ketika query percakapan gagal', async () => {
    mocks.readLearnerWhatsApp.mockResolvedValue({
      phoneNumber: '6281200000000',
      verifiedAt: null,
    });
    mocks.findExistingContact.mockResolvedValue({ id: 'contact-9', phone: '6281200000000' });
    const chain = conversationsChain({ data: { id: 'conv-9' }, error: { message: 'boom' } });

    const result = await resolveLearnerConversationId(adminWith(chain), LEARNER);

    expect(result).toBeNull();
  });
});

describe('mirrorDialogTurn', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('menulis dua pesan dengan arah yang sama seperti jalur WhatsApp', async () => {
    const { admin, insert } = messagesAdmin(null, null);

    const ok = await mirrorDialogTurn(admin, TURN);

    expect(ok).toBe(true);
    expect(insert).toHaveBeenCalledWith([
      expect.objectContaining({
        conversation_id: 'conv-9',
        sender_type: 'customer',
        content_type: 'text',
        content_text: 'Jawaban learner di web',
      }),
      expect.objectContaining({
        conversation_id: 'conv-9',
        sender_type: 'bot',
        content_text: 'Balasan Hermes',
      }),
    ]);
    // `messages` tidak punya kolom `account_id` (001_initial_schema); menyertakannya
    // membuat PostgREST menolak PGRST204 dan cermin gagal diam-diam.
    for (const row of insert.mock.calls[0][0] as Record<string, unknown>[]) {
      expect(row).not.toHaveProperty('account_id');
    }
  });

  it('memperbarui preview percakapan tanpa menaikkan unread_count', async () => {
    const { admin, updates } = messagesAdmin(null, null);

    await mirrorDialogTurn(admin, TURN);

    const payload = updates[0];
    expect(payload).toBeDefined();
    expect(payload).not.toHaveProperty('unread_count');
    expect(payload.last_message_text).toBe('Balasan Hermes');
    expect(typeof payload.last_message_at).toBe('string');
  });

  it('tidak menyentuh percakapan ketika insert pesan gagal', async () => {
    const { admin, update } = messagesAdmin({ message: 'insert ditolak' }, null);

    const ok = await mirrorDialogTurn(admin, TURN);

    expect(ok).toBe(false);
    expect(update).not.toHaveBeenCalled();
  });

  it('melaporkan false ketika update percakapan gagal', async () => {
    const { admin } = messagesAdmin(null, { message: 'update ditolak' });

    const ok = await mirrorDialogTurn(admin, TURN);

    expect(ok).toBe(false);
  });
});

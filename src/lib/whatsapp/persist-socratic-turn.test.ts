import { describe, it, expect, vi, afterEach } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

// `inbound-message-processor` imports `@/lib/document-engine`, which calls
// `createClient(...)` at module scope. On Node 20 that constructor also boots a
// Realtime client and throws "native WebSocket not found" before any test runs.
// `persistSocraticTurn` never touches the document engine, so stub the whole
// module out to keep the import graph free of module-load side effects.
vi.mock('@/lib/document-engine', () => ({
  addDocumentToSession: vi.fn(),
  prepareDocumentAction: vi.fn(),
  executeDocumentAction: vi.fn(),
  cancelDocumentAction: vi.fn(),
}));

import { persistSocraticTurn } from './inbound-message-processor';

type UpdateOpts = { count?: string } | undefined;

/**
 * Minimal PostgREST stub. `.update(values, opts)` records the opts so the test
 * can prove `count: 'exact'` was requested — without it PostgREST omits
 * Content-Range and the client yields `count: null`, silently disabling the
 * zero-row guard.
 */
function makeClient(result: {
  error?: { message: string; code?: string };
  count?: number | null;
}): { client: SupabaseClient; updateCalls: { values: unknown; opts: UpdateOpts }[] } {
  const updateCalls: { values: unknown; opts: UpdateOpts }[] = [];
  const client = {
    from: () => ({
      update: (values: unknown, opts: UpdateOpts) => {
        updateCalls.push({ values, opts });
        return { eq: () => Promise.resolve(result) };
      },
    }),
  } as unknown as SupabaseClient;
  return { client, updateCalls };
}

describe('persistSocraticTurn', () => {
  afterEach(() => vi.restoreAllMocks());

  it('opts into exact count so a zero-row UPDATE stays detectable', async () => {
    const { client, updateCalls } = makeClient({ count: 1 });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await persistSocraticTurn(client, 'eval-1', 'topic-1', { status: 'passed' }, 3, null);
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0].opts).toEqual({ count: 'exact' });
  });

  it('returns true and emits the sync line only when a row was updated', async () => {
    const { client } = makeClient({ count: 1 });
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});

    const ok = await persistSocraticTurn(client, 'eval-1', 'topic-1', { status: 'passed' }, 3, null);

    expect(ok).toBe(true);
    expect(err).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0][0]).toContain('[socratic-sync] write');
    expect(log.mock.calls[0][0]).toContain('row=eval-1');
  });

  it('returns false on a zero-row update (stuck-dialogue signature)', async () => {
    const { client } = makeClient({ count: 0 });
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const ok = await persistSocraticTurn(client, 'eval-1', 'topic-1', { status: 'passed' }, 3, null);

    expect(ok).toBe(false);
    expect(log).not.toHaveBeenCalled();
    expect(errSpy).toHaveBeenCalledOnce();
    expect(errSpy.mock.calls[0][0]).toContain('matched 0 rows');
  });

  it('returns false and reports the DB error', async () => {
    const { client } = makeClient({ error: { message: 'permission denied', code: '42501' }, count: null });
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const ok = await persistSocraticTurn(client, 'eval-1', 'topic-1', { status: 'awaiting_answer' }, 2, null);

    expect(ok).toBe(false);
    expect(log).not.toHaveBeenCalled();
    expect(errSpy.mock.calls[0][0]).toContain('permission denied');
  });
});

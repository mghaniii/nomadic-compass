import { describe, it, expect, vi, beforeAll } from 'vitest';

import { waIdHashFromPhone } from '@/lib/horizon/wa-identity';

/**
 * Stateful mock for the service-role client + the route-scoped server client.
 * The previous version hard-coded a single query shape per table; the new
 * reconciliation logic composes several lookups (links → identity → owner
 * links → auth users), so the mock now resolves a small in-memory schema.
 */
interface MockState {
  learners: Array<{ id: string; display_name: string }>;
  identities: Array<{
    id: string;
    learner_id: string;
    wa_id_hash: string;
    phone_number: string;
  }>;
  links: Array<{
    auth_user_id: string;
    learner_id: string;
    verified_at: string | null;
    revoked_at: string | null;
  }>;
  authUsers: Array<{
    id: string;
    email: string;
    user_metadata: Record<string, unknown>;
  }>;
}

const AUTH_USER = 'auth-user-001';
const LEARNER_A = 'learner-a';
const LEARNER_B = 'learner-b';
const OTHER_USER = 'auth-user-002';

function createState(): MockState {
  return {
    learners: [],
    identities: [],
    links: [],
    authUsers: [{ id: AUTH_USER, email: 'me@example.com', user_metadata: {} }],
  };
}

type Row = Record<string, unknown>;

class Chain {
  private preds: Array<{
    field: string;
    value: unknown;
    isNull?: boolean;
    negated?: boolean;
  }> = [];
  private orderField?: string;
  private orderAsc = true;
  private limitN?: number;
  private terminal?: 'maybeSingle' | 'single';

  constructor(
    private readonly rows: () => Row[],
    private readonly mutate?: (rows: Row[]) => void,
    private readonly conflictKeys?: string[]
  ) {}

  eq(f: string, v: unknown) {
    this.preds.push({ field: f, value: v });
    return this;
  }
  neq(f: string, v: unknown) {
    this.preds.push({ field: f, value: v, negated: true });
    return this;
  }
  is(f: string, v: unknown) {
    this.preds.push({ field: f, value: v, isNull: true });
    return this;
  }
  order(f: string, opts?: { ascending?: boolean }) {
    this.orderField = f;
    this.orderAsc = opts?.ascending ?? true;
    return this;
  }
  limit(n: number) {
    this.limitN = n;
    return this;
  }
  select() {
    return this;
  }
  maybeSingle() {
    this.terminal = 'maybeSingle';
    return this;
  }
  single() {
    this.terminal = 'single';
    return this;
  }

  private resolve(): Row[] {
    let rows = this.rows();
    for (const p of this.preds) {
      if (p.isNull) {
        rows = rows.filter((r) =>
          p.value === null
            ? r[p.field] === null || r[p.field] === undefined
            : r[p.field] === p.value
        );
      } else if (p.negated) {
        rows = rows.filter((r) => r[p.field] !== p.value);
      } else {
        rows = rows.filter((r) => r[p.field] === p.value);
      }
    }
    if (this.orderField) {
      const field = this.orderField;
      rows = [...rows].sort((a, b) => {
        const av = a[field] as string | undefined;
        const bv = b[field] as string | undefined;
        if (av === bv) return 0;
        const cmp = av !== undefined && bv !== undefined ? (av < bv ? -1 : 1) : 0;
        return this.orderAsc ? cmp : -cmp;
      });
    }
    if (this.limitN !== undefined) rows = rows.slice(0, this.limitN);
    return rows;
  }

  async settle() {
    const rows = this.resolve();
    if (this.mutate) this.mutate(rows);
    if (this.terminal === 'single') {
      return { data: rows[0] ?? null, error: rows[0] ? null : { message: 'no rows' } };
    }
    if (this.terminal === 'maybeSingle') {
      return { data: rows[0] ?? null, error: null };
    }
    return { data: rows, error: null };
  }

  then<TResult>(
    onFulfilled?:
      | ((value: { data: unknown; error: unknown }) => TResult | PromiseLike<TResult>)
      | null,
    onRejected?: ((reason: unknown) => TResult | PromiseLike<TResult>) | null
  ): PromiseLike<TResult> {
    return this.settle().then(onFulfilled as never, onRejected as never) as PromiseLike<TResult>;
  }
}

function makeAdmin(state: MockState) {
  const rowsFor = (table: string): Row[] =>
    ({
      learners: state.learners,
      whatsapp_identities: state.identities,
      learner_auth_links: state.links,
    }[table] ?? []) as Row[];

  return {
    auth: {
      admin: {
        createUser: vi.fn(async ({ email }: { email: string }) => {
          const user = { id: `auth-user-${state.authUsers.length + 1}`, email, user_metadata: {} };
          state.authUsers.push(user);
          return { data: { user }, error: null };
        }),
        updateUserById: vi.fn(async (id: string, attrs: { user_metadata?: Record<string, unknown> }) => {
          const user = state.authUsers.find((u) => u.id === id);
          if (user && attrs.user_metadata) user.user_metadata = attrs.user_metadata;
          return { data: { user }, error: null };
        }),
        getUserById: vi.fn(async (id: string) => {
          const user = state.authUsers.find((u) => u.id === id);
          return { data: { user: user ?? null }, error: null };
        }),
      },
    },
    from: (table: string) => {
      const rows = rowsFor(table);
      return {
        select: () => new Chain(() => rows),
        insert: (payload: Row) => {
          // Eager, so `.insert(...).select('id').single()` can read the row.
          rows.push({ ...payload });
          return new Chain(() => rows);
        },
        update: (payload: Row) =>
          new Chain(() => rows, (matched) => {
            for (const row of matched) Object.assign(row, payload);
          }),
        upsert: (payload: Row) => {
          const existing = rows.find(
            (r) =>
              r.auth_user_id === payload.auth_user_id &&
              r.learner_id === payload.learner_id
          );
          if (existing) Object.assign(existing, payload);
          else rows.push({ ...payload });
          return new Chain(() => rows);
        },
      };
    },
  };
}

const mockGetUser = vi.fn();

const { mockCreateClient } = vi.hoisted(() => {
  const mockCreateClient = vi.fn();
  return { mockCreateClient };
});

vi.mock('@supabase/supabase-js', () => ({
  createClient: mockCreateClient,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
  })),
}));

let state: MockState;
let admin: ReturnType<typeof makeAdmin>;

function withState(next: MockState) {
  state = next;
  admin = makeAdmin(state);
  mockCreateClient.mockReturnValue(admin);
}

function setEnv() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-role-key';
}

function post(body: unknown) {
  return new Request('http://localhost:3000/api/auth/wa-challenge/direct-link', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/auth/wa-challenge/direct-link', () => {
  beforeAll(() => {
    setEnv();
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
  });

  it('menolak request jika nomor telepon kosong atau terlalu pendek', async () => {
    withState(createState());
    const { POST } = await import('./route');
    const res = await POST(post({ phoneNumber: '123' }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBeDefined();
  });

  it('berhasil menormalkan nomor telepon lokal (0812...) dan menautkan profil pembelajar', async () => {
    withState(createState());
    const { POST } = await import('./route');
    const res = await POST(post({ phoneNumber: '0812-3456-7890', displayName: 'Ahmad Fauzi' }));
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.success).toBe(true);
    expect(json.phoneNumber).toBe('+6281234567890');
    expect(json.displayName).toBe('Ahmad Fauzi');

    expect(state.identities).toHaveLength(1);
    expect(state.identities[0].phone_number).toBe('+6281234567890');
    expect(state.identities[0].wa_id_hash).toBe(waIdHashFromPhone('6281234567890'));
    expect(state.links).toHaveLength(1);
    expect(state.links[0].auth_user_id).toBe(json.authUserId);
  });

  it('tidak membuat learner baru saat user sudah terikat ke sebuah learner', async () => {
    const existing = createState();
    existing.learners.push({ id: LEARNER_A, display_name: 'Lama' });
    existing.links.push({
      auth_user_id: AUTH_USER,
      learner_id: LEARNER_A,
      verified_at: '2026-01-01T00:00:00Z',
      revoked_at: null,
    });
    withState(existing);
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: AUTH_USER } }, error: null });

    const { POST } = await import('./route');
    const res = await POST(post({ phoneNumber: '0812-3456-7890' }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.learnerId).toBe(LEARNER_A);
    expect(existing.learners).toHaveLength(1); // no second learner spawned
    expect(existing.identities[0].learner_id).toBe(LEARNER_A);
  });

  it('memindahkan identitas orphan ke learner yang sudah aktif dari user', async () => {
    const existing = createState();
    existing.learners.push(
      { id: LEARNER_A, display_name: 'Sesi Sekarang' },
      { id: LEARNER_B, display_name: 'Sisa WA Lama' }
    );
    // Identity filed under a learner with no auth link — the "Offline" bug.
    existing.identities.push({
      id: 'i1',
      learner_id: LEARNER_B,
      wa_id_hash: waIdHashFromPhone('6281234567890'),
      phone_number: '6281234567890',
    });
    existing.links.push({
      auth_user_id: AUTH_USER,
      learner_id: LEARNER_A,
      verified_at: '2026-09-01T00:00:00Z',
      revoked_at: null,
    });
    withState(existing);
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: AUTH_USER } }, error: null });

    const { POST } = await import('./route');
    const res = await POST(post({ phoneNumber: '0812-3456-7890' }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.learnerId).toBe(LEARNER_A);
    expect(existing.identities[0].learner_id).toBe(LEARNER_A);
    expect(existing.identities).toHaveLength(1); // moved, not duplicated
  });

  it('menolak (409) jika nomor dimiliki user lain yang masih aktif', async () => {
    const existing = createState();
    existing.learners.push(
      { id: LEARNER_A, display_name: 'Saya' },
      { id: LEARNER_B, display_name: 'Orang Lain' }
    );
    existing.identities.push({
      id: 'i1',
      learner_id: LEARNER_B,
      wa_id_hash: waIdHashFromPhone('6281234567890'),
      phone_number: '+6281234567890',
    });
    existing.links.push(
      {
        auth_user_id: AUTH_USER,
        learner_id: LEARNER_A,
        verified_at: '2026-09-01T00:00:00Z',
        revoked_at: null,
      },
      {
        auth_user_id: OTHER_USER,
        learner_id: LEARNER_B,
        verified_at: '2026-09-01T00:00:00Z',
        revoked_at: null,
      }
    );
    existing.authUsers.push({ id: OTHER_USER, email: 'other@example.com', user_metadata: {} });
    withState(existing);
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: AUTH_USER } }, error: null });

    const { POST } = await import('./route');
    const res = await POST(post({ phoneNumber: '0812-3456-7890' }));

    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain('sudah ditautkan');
    expect(existing.identities[0].learner_id).toBe(LEARNER_B); // untouched
  });

  it('mencabut link lama ke learner lain agar identitas resolusi deterministik', async () => {
    const existing = createState();
    existing.learners.push(
      { id: LEARNER_A, display_name: 'Aktif' },
      { id: LEARNER_B, display_name: 'Lama' }
    );
    // The active link resolves to LEARNER_A (newest verified); LEARNER_B is a
    // stale leftover link from an earlier auto-provision.
    existing.links.push(
      {
        auth_user_id: AUTH_USER,
        learner_id: LEARNER_B,
        verified_at: '2026-01-01T00:00:00Z',
        revoked_at: null,
      },
      {
        auth_user_id: AUTH_USER,
        learner_id: LEARNER_A,
        verified_at: '2026-09-01T00:00:00Z',
        revoked_at: null,
      }
    );
    withState(existing);
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: AUTH_USER } }, error: null });

    const { POST } = await import('./route');
    const res = await POST(post({ phoneNumber: '0812-3456-7890' }));
    expect(res.status).toBe(200);

    // The identity follows the active learner...
    expect(existing.identities[0].learner_id).toBe(LEARNER_A);
    // ...and the stale link to the other learner is retired.
    const stale = existing.links.find((l) => l.learner_id === LEARNER_B);
    expect(stale?.revoked_at).not.toBeNull();
    const active = existing.links.filter((l) => l.revoked_at === null);
    expect(active).toHaveLength(1);
    expect(active[0].learner_id).toBe(LEARNER_A);
  });
});

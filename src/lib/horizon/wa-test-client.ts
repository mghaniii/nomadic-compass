import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * In-memory stand-in for the service-role Supabase client, used by the
 * wa-identity and /status route tests. It implements just the fluent slice the
 * code under test exercises (`from/select/eq/neq/is/order/limit/maybeSingle/
 * insert/update`) and resolves against a mutable `state` object so tests can
 * assert on the mutations the reconciliation performs.
 *
 * `update(...)` chains are awaited by the code without reading the result, so
 * a Query is also a thenable — settling applies the payload to the matched
 * rows (which are references into `state`, so the mutation is observable).
 */

export interface TestLink {
  auth_user_id: string;
  learner_id: string;
  verified_at: string | null;
  revoked_at: string | null;
}

export interface TestIdentity {
  id: string;
  learner_id: string;
  wa_id_hash: string;
  phone_number: string;
  verified_at: string | null;
  created_at: string;
}

export interface TestState {
  links: TestLink[];
  identities: TestIdentity[];
  /** authUserId -> email, for the anonymous-session takeover rule. */
  emails: Record<string, string>;
  /** authUserId -> user_metadata (e.g. `{ phone_number }` set by direct-link). */
  metadata?: Record<string, Record<string, unknown>>;
}

type Row = Record<string, unknown>;

interface Predicate {
  field: string;
  value: unknown;
  isNull?: boolean;
  negated?: boolean;
}

class Query {
  private preds: Predicate[] = [];
  private orderField?: string;
  private orderAsc = true;
  private limitN?: number;

  constructor(
    private readonly rows: () => Row[],
    private readonly apply?: (rows: Row[]) => void
  ) {}

  eq(field: string, value: unknown): this {
    this.preds.push({ field, value });
    return this;
  }
  neq(field: string, value: unknown): this {
    this.preds.push({ field, value, negated: true });
    return this;
  }
  is(field: string, value: unknown): this {
    this.preds.push({ field, value, isNull: true });
    return this;
  }
  order(field: string, opts?: { ascending?: boolean }): this {
    this.orderField = field;
    this.orderAsc = opts?.ascending ?? true;
    return this;
  }
  limit(n: number): this {
    this.limitN = n;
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
        const av = a[field] as string | number | undefined;
        const bv = b[field] as string | number | undefined;
        if (av === bv) return 0;
        const cmp = av !== undefined && bv !== undefined ? (av < bv ? -1 : 1) : 0;
        return this.orderAsc ? cmp : -cmp;
      });
    }
    if (this.limitN !== undefined) rows = rows.slice(0, this.limitN);
    return rows;
  }

  async maybeSingle() {
    const rows = this.resolve();
    return { data: rows[0] ?? null, error: null };
  }

  then<TResult = unknown>(
    onFulfilled?:
      | ((value: { data: Row[] | null; error: null }) => TResult | PromiseLike<TResult>)
      | null,
    onRejected?: ((reason: unknown) => TResult | PromiseLike<TResult>) | null
  ): PromiseLike<TResult> {
    // A select chain awaited without a terminal resolves to the full row set;
    // an update chain applies its payload to the matched rows.
    const rows = this.resolve();
    if (this.apply) this.apply(rows);
    const value = this.apply
      ? { data: null, error: null }
      : { data: rows, error: null };
    return Promise.resolve(value).then(
      onFulfilled as never,
      onRejected as never
    ) as PromiseLike<TResult>;
  }
}

export function makeFakeAdmin(state: TestState): SupabaseClient {
  const tableRows = (table: string): Row[] =>
    (table === 'learner_auth_links' ? state.links : state.identities) as unknown as Row[];

  const client = {
    from: (table: string) => {
      if (table !== 'learner_auth_links' && table !== 'whatsapp_identities') {
        throw new Error(`makeFakeAdmin: unexpected table "${table}"`);
      }
      return {
        select: () => new Query(() => tableRows(table)),
        insert: (payload: Row) => {
          state.identities.push(payload as unknown as TestIdentity);
          return Promise.resolve({ data: payload, error: null });
        },
        update: (payload: Row) =>
          new Query(() => tableRows(table), (rows) => {
            for (const row of rows) Object.assign(row, payload);
          }),
      };
    },
    auth: {
      admin: {
        getUserById: (uid: string) =>
          Promise.resolve({
            data: {
              user: {
                email: state.emails[uid] ?? null,
                user_metadata: state.metadata?.[uid] ?? {},
              },
            },
            error: null,
          }),
      },
    },
  };
  return client as unknown as SupabaseClient;
}

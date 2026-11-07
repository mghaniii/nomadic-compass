import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  compareActiveTopics,
  pickActiveTopic,
  pickMostRecentlyTouchedTopic,
  resolveActiveTopic,
  type ActiveTopicCandidate,
} from './active-topic';

function topic(overrides: Partial<ActiveTopicCandidate> & { id: string }): ActiveTopicCandidate {
  return {
    status: 'active',
    updated_at: '2026-09-01T00:00:00.000Z',
    last_activated_at: '2026-09-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('compareActiveTopics', () => {
  it('mengutamakan last_activated_at terbaru', () => {
    const a = topic({ id: 'a', last_activated_at: '2026-09-01T00:00:00.000Z' });
    const b = topic({ id: 'b', last_activated_at: '2026-09-10T00:00:00.000Z' });

    expect(compareActiveTopics(a, b)).toBeGreaterThan(0); // b lebih dulu
  });

  it('menempatkan last_activated_at null di urutan terakhir', () => {
    const withNull = topic({ id: 'a', last_activated_at: null });
    const withDate = topic({ id: 'b', last_activated_at: '2020-01-01T00:00:00.000Z' });

    expect(compareActiveTopics(withNull, withDate)).toBeGreaterThan(0);
  });

  it('memakai updated_at sebagai tie-break — persis urutan /inbox yang sudah bekerja', () => {
    const shared = '2026-09-05T00:00:00.000Z';
    const older = topic({ id: 'a', last_activated_at: shared, updated_at: '2026-09-06T00:00:00.000Z' });
    const newer = topic({ id: 'b', last_activated_at: shared, updated_at: '2026-09-07T00:00:00.000Z' });

    // Urutan lama /inbox: last_activated_at DESC NULLS LAST, updated_at DESC
    expect(compareActiveTopics(older, newer)).toBeGreaterThan(0); // b lebih dulu
  });

  it('updated_at terbaru menang ketika keduanya belum pernah diaktifkan (NULL)', () => {
    // Kasus nyata: topik yang dibuat sebelum alur aktivasi ada punya
    // last_activated_at NULL — pemenangnya ditentukan updated_at.
    const staleTopic = topic({
      id: 'stale',
      last_activated_at: null,
      updated_at: '2026-08-01T00:00:00.000Z',
    });
    const freshTopic = topic({
      id: 'fresh',
      last_activated_at: null,
      updated_at: '2026-09-10T00:00:00.000Z',
    });

    expect(pickActiveTopic([staleTopic, freshTopic])?.id).toBe('fresh');
    expect(pickActiveTopic([freshTopic, staleTopic])?.id).toBe('fresh');
  });

  it('urutan hasil tidak bergantung pada urutan array masukan', () => {
    // Regresi: webhook lama mengurutkan updated_at saja, web mengurutkan
    // last_activated_at lalu updated_at — keduanya bisa memilih topik BERBEDA.
    // Apa pun urutan input dari DB, resolver harus memilih yang sama.
    const byActivation = topic({
      id: 'aaa',
      last_activated_at: '2026-09-20T00:00:00.000Z',
      updated_at: '2026-09-21T00:00:00.000Z',
    });
    const byUpdate = topic({
      id: 'zzz',
      last_activated_at: '2026-09-01T00:00:00.000Z',
      updated_at: '2026-09-25T00:00:00.000Z',
    });

    expect(pickActiveTopic([byActivation, byUpdate])?.id).toBe('aaa');
    expect(pickActiveTopic([byUpdate, byActivation])?.id).toBe('aaa');
  });

  it('stabil memakai id ketika kedua timestamp sama', () => {
    const shared = { last_activated_at: '2026-09-05T00:00:00.000Z', updated_at: '2026-09-05T00:00:00.000Z' };
    const a = topic({ id: 'aaa', ...shared });
    const b = topic({ id: 'bbb', ...shared });

    expect(compareActiveTopics(a, b)).toBeLessThan(0);
    expect(compareActiveTopics(b, a)).toBeGreaterThan(0);
    expect(compareActiveTopics(a, a)).toBe(0);
  });
});

describe('pickActiveTopic', () => {
  it('mengembalikan null untuk daftar kosong / null', () => {
    expect(pickActiveTopic(null)).toBeNull();
    expect(pickActiveTopic([])).toBeNull();
  });

  it('memilih di antara beberapa topik active walau urutan DB berbeda', () => {
    // Skenario regresi: webhook mengurutkan `updated_at`, web API mengurutkan
    // `last_activated_at`. Dengan dua topik active, keduanya dulu bisa memilih
    // topik BERBEDA. Resolver harus selalu memilih yang sama.
    const staleButRecentlyUpdated = topic({
      id: 'topic-a',
      updated_at: '2026-09-20T00:00:00.000Z',
      last_activated_at: '2026-09-01T00:00:00.000Z',
    });
    const recentlyActivated = topic({
      id: 'topic-b',
      updated_at: '2026-09-02T00:00:00.000Z',
      last_activated_at: '2026-09-19T00:00:00.000Z',
    });

    expect(pickActiveTopic([staleButRecentlyUpdated, recentlyActivated])?.id).toBe('topic-b');
    expect(pickActiveTopic([recentlyActivated, staleButRecentlyUpdated])?.id).toBe('topic-b');
  });

  it('mengabaikan topik non-active selama masih ada yang active', () => {
    const paused = topic({ id: 'paused', status: 'paused', last_activated_at: '2026-09-30T00:00:00.000Z' });
    const active = topic({ id: 'active', status: 'active', last_activated_at: '2026-09-01T00:00:00.000Z' });

    expect(pickActiveTopic([paused, active])?.id).toBe('active');
  });

  it('jatuh ke topik terbaik yang tersedia bila tidak ada yang active', () => {
    const archived = topic({ id: 'archived', status: 'archived', last_activated_at: '2026-09-02T00:00:00.000Z' });
    const mastered = topic({ id: 'mastered', status: 'mastered', last_activated_at: '2026-09-01T00:00:00.000Z' });

    expect(pickActiveTopic([archived, mastered])?.id).toBe('archived');
  });

  it('tidak memutasi urutan array masukan', () => {
    const list = [topic({ id: 'a', last_activated_at: '2026-09-01T00:00:00.000Z' }), topic({ id: 'b', last_activated_at: '2026-09-09T00:00:00.000Z' })];
    const snapshot = list.map((t) => t.id);

    pickActiveTopic(list);

    expect(list.map((t) => t.id)).toEqual(snapshot);
  });
});

describe('resolveActiveTopic', () => {
  /**
   * Supabase query builders are thenables: `await builder` resolves the query.
   * This stub mirrors that shape (each method returns the builder, `await`
   * resolves it) so the resolver is exercised exactly as it runs in production.
   */
  function dbReturning(result: { data: unknown; error?: { message: string } | null }) {
    const eqCalls: unknown[][] = [];
    const builder: Record<string, unknown> = {
      select: () => builder,
      order: () => builder,
      eq: (...args: unknown[]) => {
        eqCalls.push(args);
        return builder;
      },
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: result.data, error: result.error ?? null }).then(resolve),
    };
    return { db: { from: () => builder } as unknown as SupabaseClient, eqCalls };
  }

  it('membatasi query ke learner dan mengembalikan topik terbaik', async () => {
    const rows = [
      topic({ id: 'stale', last_activated_at: '2026-09-01T00:00:00.000Z' }),
      topic({ id: 'fresh', last_activated_at: '2026-09-15T00:00:00.000Z' }),
    ];
    const { db, eqCalls } = dbReturning({ data: rows });

    const result = await resolveActiveTopic(db, 'learner-1');

    expect(result?.id).toBe('fresh');
    expect(eqCalls).toContainEqual(['learner_id', 'learner-1']);
  });

  it('mengembalikan null ketika query gagal', async () => {
    const { db } = dbReturning({ data: null, error: { message: 'boom' } });

    expect(await resolveActiveTopic(db, 'learner-1')).toBeNull();
  });
});
describe('paritas dengan perilaku /inbox lama (yang sudah bekerja)', () => {
  /**
   * Cara LAMA memilih topik aktif, ditulis ulang secara independen langsung dari
   * semantik SQL-nya — sengaja TIDAK memakai `compareActiveTopics`, supaya test
   * ini benar-benar membandingkan dua implementasi, bukan membandingkan modul
   * dengan dirinya sendiri:
   *
   *   .eq('status','active')
   *   .order('last_activated_at', { ascending:false, nullsFirst:false })
   *   .order('updated_at', { ascending:false })
   *   .limit(1)
   */
  function legacyActiveTopicId(rows: ActiveTopicCandidate[]): string | null {
    const stamp = (value: string | null | undefined) => (value ? Date.parse(value) : -Infinity);
    const ordered = [...rows].sort((a, b) => {
      const aActivated = stamp(a.last_activated_at);
      const bActivated = stamp(b.last_activated_at);
      if (aActivated !== bActivated) return bActivated - aActivated;

      const aUpdated = stamp(a.updated_at);
      const bUpdated = stamp(b.updated_at);
      if (aUpdated !== bUpdated) return bUpdated - aUpdated;

      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
    return ordered.find((t) => t.status === 'active')?.id ?? null;
  }

  const scenarios: Array<{ name: string; rows: ActiveTopicCandidate[] }> = [
    {
      name: 'satu topik active',
      rows: [
        topic({ id: 'only', last_activated_at: '2026-09-10T00:00:00.000Z' }),
        topic({ id: 'paused-1', status: 'paused', last_activated_at: '2026-09-20T00:00:00.000Z' }),
      ],
    },
    {
      name: 'dua active, last_activated_at berbeda',
      rows: [
        topic({ id: 'a', last_activated_at: '2026-09-01T00:00:00.000Z' }),
        topic({ id: 'b', last_activated_at: '2026-09-15T00:00:00.000Z' }),
      ],
    },
    {
      name: 'dua active, last_activated_at sama (updated_at menentukan)',
      rows: [
        topic({ id: 'a', last_activated_at: '2026-09-15T00:00:00.000Z', updated_at: '2026-09-16T00:00:00.000Z' }),
        topic({ id: 'b', last_activated_at: '2026-09-15T00:00:00.000Z', updated_at: '2026-09-18T00:00:00.000Z' }),
      ],
    },
    {
      name: 'semua last_activated_at NULL (topik lama)',
      rows: [
        topic({ id: 'a', last_activated_at: null, updated_at: '2026-08-01T00:00:00.000Z' }),
        topic({ id: 'b', last_activated_at: null, updated_at: '2026-09-02T00:00:00.000Z' }),
      ],
    },
    {
      name: 'campuran NULL dan terisi',
      rows: [
        topic({ id: 'a', last_activated_at: null, updated_at: '2026-09-30T00:00:00.000Z' }),
        topic({ id: 'b', last_activated_at: '2026-08-01T00:00:00.000Z', updated_at: '2026-08-02T00:00:00.000Z' }),
      ],
    },
    {
      name: 'topik active tertua vs archived terbaru',
      rows: [
        topic({ id: 'archived-newest', status: 'archived', last_activated_at: '2026-09-30T00:00:00.000Z' }),
        topic({ id: 'active-older', last_activated_at: '2026-09-01T00:00:00.000Z' }),
      ],
    },
  ];

  for (const scenario of scenarios) {
    it(`memilih topik yang sama dengan cara lama: ${scenario.name}`, () => {
      const expected = legacyActiveTopicId(scenario.rows);

      // Hasil tidak boleh bergantung pada urutan array dari PostgREST.
      expect(pickActiveTopic(scenario.rows)?.id ?? null).toBe(expected);
      expect(pickActiveTopic([...scenario.rows].reverse())?.id ?? null).toBe(expected);
    });
  }
});
describe('pickMostRecentlyTouchedTopic — topik yang terakhir disentuh', () => {
  it('memilih topik dengan updated_at terbaru, bukan last_activated_at terbaru', () => {
    // Regresi gejala nyata: learner membuka sesi baru di topik A (send-socratic
    // menyentuh A.updated_at), sementara topik B punya sesi LAMA dengan
    // last_activated_at lebih baru. Pilihan harus A — kalau tidak, balasan
    // WhatsApp membahas topik yang salah.
    const seededNow = topic({
      id: 'topic-a',
      updated_at: '2026-09-20T07:22:06.000Z',
      last_activated_at: '2026-09-10T00:00:00.000Z',
    });
    const oldSessionNewerActivation = topic({
      id: 'topic-b',
      updated_at: '2026-09-15T00:00:00.000Z',
      last_activated_at: '2026-09-19T00:00:00.000Z',
    });

    expect(pickMostRecentlyTouchedTopic([seededNow, oldSessionNewerActivation])?.id).toBe('topic-a');
    expect(pickMostRecentlyTouchedTopic([oldSessionNewerActivation, seededNow])?.id).toBe('topic-a');
  });

  it('memakai last_activated_at sebagai tie-break bila updated_at sama', () => {
    const shared = '2026-09-20T00:00:00.000Z';
    const olderActivation = topic({ id: 'a', updated_at: shared, last_activated_at: '2026-09-01T00:00:00.000Z' });
    const newerActivation = topic({ id: 'b', updated_at: shared, last_activated_at: '2026-09-15T00:00:00.000Z' });

    expect(pickMostRecentlyTouchedTopic([olderActivation, newerActivation])?.id).toBe('b');
  });

  it('stabil tanpa memandang urutan input dan null-safe', () => {
    const a = topic({ id: 'aaa', updated_at: null, last_activated_at: null });
    const b = topic({ id: 'bbb', updated_at: null, last_activated_at: null });

    expect(pickMostRecentlyTouchedTopic([a, b])?.id).toBe('aaa');
    expect(pickMostRecentlyTouchedTopic([b, a])?.id).toBe('aaa');
    expect(pickMostRecentlyTouchedTopic([])).toBeNull();
    expect(pickMostRecentlyTouchedTopic(null)).toBeNull();
  });
});
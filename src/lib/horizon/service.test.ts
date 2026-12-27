import { describe, it, expect, vi } from 'vitest';
import {
  getDefaultHorizonDashboardData,
  getHorizonDashboardData,
  getOrCreateLearnerId,
} from './service';

describe('Nomadic Compass Heutagogy Service', () => {
  it('returns valid default dashboard data with full Bento entities', () => {
    const data = getDefaultHorizonDashboardData('Budi');
    expect(data.learner.displayName).toBe('Budi');
    expect(data.manifestation.cycleNumber).toBeGreaterThanOrEqual(1);
    expect(data.manifestation.stages).toHaveLength(4);
    expect(data.compass.totalReflectionsCount).toBeGreaterThanOrEqual(0);
    expect(data.memoryVault.preservedItems.length).toBeGreaterThanOrEqual(0);
    expect(data.memoryVault.fadingItems.length).toBeGreaterThanOrEqual(0);
    expect(data.activeTopicId).toBeNull();
    expect(data.activeCircadianPlan).toBeNull();
    expect(data.contemplationQuotes).toBeDefined();
    expect(data.contemplationQuotes?.length).toBe(4);
    expect(data.activeContemplationQuote).toBeDefined();
    expect(data.mentalStatus.conditionLabel).not.toMatch(/[\u{1F300}-\u{1F9FF}]/u); // Free of emojis
  });

  it('falls back to default data gracefully when Supabase client throws or fails', async () => {
    const mockSupabase = {
      from: vi.fn().mockImplementation(() => {
        throw new Error('Database connection timeout');
      }),
    } as any;

    const data = await getHorizonDashboardData('user-123', 'test@example.com', mockSupabase);
    expect(data).toBeDefined();
    expect(data.learner.displayName).toBe('test');
    expect(data.manifestation.cycleNumber).toBeGreaterThanOrEqual(1);
  });

  it('resolves existing learner_id if already linked in learner_auth_links', async () => {
    const mockSupabase = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            is: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                limit: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { learner_id: 'existing-learner-uuid' },
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
    } as any;

    const learnerId = await getOrCreateLearnerId('auth-uuid-1', 'alex@example.com', mockSupabase);
    expect(learnerId).toBe('existing-learner-uuid');
  });

  it('handles non-UUID itemId in submitRecallEvaluation by resolving to a valid UUID', async () => {
    const { submitRecallEvaluation } = await import('./service');
    const mockSupabase = {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === 'learner_auth_links') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                is: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    limit: vi.fn().mockReturnValue({
                      maybeSingle: vi.fn().mockResolvedValue({
                        data: { learner_id: '00000000-0000-0000-0000-000000000001' },
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'recall_items') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                limit: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: '11111111-1111-1111-1111-111111111111' },
                  }),
                }),
              }),
            }),
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ data: null, error: null }),
            }),
          };
        }
        if (table === 'recall_events') {
          return {
            insert: vi.fn().mockImplementation((eventData: any) => ({
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: {
                    id: '22222222-2222-2222-2222-222222222222',
                    recall_item_id: eventData.recall_item_id,
                    score: eventData.score,
                  },
                  error: null,
                }),
              }),
            })),
          };
        }
        return {};
      }),
    } as any;

    const result = await submitRecallEvaluation(
      'auth-uuid-1',
      {
        itemId: 'rec-3', // Non-UUID mock ID
        userAnswer: 'Memori disimpan di sinapsis',
        score: 0.95,
      },
      mockSupabase
    );

    expect(result).toBeDefined();
    expect(result.recall_item_id).toBe('11111111-1111-1111-1111-111111111111');
    expect(result.score).toBe(0.95);
  });

  describe('Learning Paths (Peta Langkah Belajar) Service', () => {
    it('returns valid default learning paths data conforming to clean starting design', async () => {
      const { getDefaultLearningPathsData } = await import('./service');
      const data = getDefaultLearningPathsData('Alif');
      expect(data.learnerName).toBe('Alif');
      expect(data.activeTargetCount).toBe(0);
      expect(data.streakDays).toBe(1);
      expect(data.sprint.sprintNumber).toBe(1);
      expect(data.sprint.modules).toHaveLength(3);
      expect(data.sprint.modules[0].status).toBe('active');
      expect(data.sprint.modules[1].status).toBe('locked');
      expect(data.sprint.modules[2].status).toBe('locked');
      expect(data.backlog).toHaveLength(0);
      expect(data.mindfulQuote.text).toContain('Ilmu iku kelakone kanthi laku');
    });

    it('creates a new learning target successfully in Supabase topics table', async () => {
      const { createLearningTarget } = await import('./service');
      const mockSupabase = {
        from: vi.fn().mockImplementation((table: string) => {
          if (table === 'learner_auth_links') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  is: vi.fn().mockReturnValue({
                    order: vi.fn().mockReturnValue({
                      limit: vi.fn().mockReturnValue({
                        maybeSingle: vi.fn().mockResolvedValue({
                          data: { learner_id: 'learner-uuid-1' },
                          error: null,
                        }),
                      }),
                    }),
                  }),
                }),
              }),
            };
          }
          if (table === 'topics') {
            return {
              insert: vi.fn().mockReturnValue({
                select: vi.fn().mockReturnValue({
                  single: vi.fn().mockResolvedValue({
                    data: {
                      id: 'new-topic-uuid',
                      learner_id: 'learner-uuid-1',
                      title: 'Mastering Rust Async Tokio',
                      status: 'active',
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          return {};
        }),
      } as any;

      const result = await createLearningTarget(
        'auth-user-1',
        {
          title: 'Mastering Rust Async Tokio',
          description: 'Deep dive into asynchronous I/O in Rust',
        },
        mockSupabase
      );

      expect(result).toBeDefined();
      expect(result.id).toBe('new-topic-uuid');
      expect(result.title).toBe('Mastering Rust Async Tokio');
    });
  });

  describe('cleanUserFacingQuote sanitization', () => {
    it('strips all emotion tags, calm percentages, and Hermes analysis labels', async () => {
      const { cleanUserFacingQuote } = await import('@/components/horizon/inner-horizon-quote-card');
      const raw = '“[Calm: 40%] [Analisis Hermes Web]: Bagus, kamu jujur mengakui kebingungan—itu langkah penting dalam belajar.”';
      const cleaned = cleanUserFacingQuote(raw);
      expect(cleaned).toBe('“Bagus, kamu jujur mengakui kebingungan—itu langkah penting dalam belajar.”');
    });

    it('handles multiple compound bracket tags and trailing colons cleanly', async () => {
      const { cleanUserFacingQuote } = await import('@/components/horizon/inner-horizon-quote-card');
      const raw = '[Emosi: Penasaran] [Calm: 85%] [Analisis Hermes WA]: Menarik sekali bagaimana kamu membedah struktur ini.';
      const cleaned = cleanUserFacingQuote(raw);
      expect(cleaned).toBe('“Menarik sekali bagaimana kamu membedah struktur ini.”');
    });
  });

  describe('cleanVaultConceptTitle sanitization', () => {
    it('strips Zen Focus Active Recall prefix cleanly from prompt', async () => {
      const { cleanVaultConceptTitle } = await import('@/components/horizon/memory-vault-card');
      expect(cleanVaultConceptTitle('Zen Focus Active Recall: JavaScript Dasar')).toBe('JavaScript Dasar');
      expect(cleanVaultConceptTitle('Zen Focus Active Recall: Belajar berlogika ilmiah dasar')).toBe('Belajar berlogika ilmiah dasar');
      expect(cleanVaultConceptTitle('Zen Focus Recall: Next.js Server Components')).toBe('Next.js Server Components');
      expect(cleanVaultConceptTitle('Active Recall: Docker Networking')).toBe('Docker Networking');
      expect(cleanVaultConceptTitle('Git Branching')).toBe('Git Branching');
    });
  });

  describe('Zen Focus Quiz reflection tagging (Cakrawala Batin regression)', () => {
    it('distinguishes tagged quiz essays from genuine self-reflections', async () => {
      const { isZenQuizReflection, ZEN_QUIZ_REFLECTION_PREFIX } = await import('./service');
      expect(ZEN_QUIZ_REFLECTION_PREFIX).toBe('[Refleksi Kuis Zen Focus]');
      expect(isZenQuizReflection(`${ZEN_QUIZ_REFLECTION_PREFIX} Closure adalah fungsi inner...`)).toBe(true);
      expect(isZenQuizReflection(`   ${ZEN_QUIZ_REFLECTION_PREFIX}Closure adalah...`)).toBe(true);
      expect(isZenQuizReflection(`[Kondisi: Stuck] ${ZEN_QUIZ_REFLECTION_PREFIX}Closure adalah...`)).toBe(true);
      expect(isZenQuizReflection('Belajar itu seperti bertani, butuh kesabaran.')).toBe(false);
      expect(isZenQuizReflection('[Analisis Hermes Web]: Kamu jujur mengakui kebingungan.')).toBe(false);
      expect(isZenQuizReflection(null)).toBe(false);
      expect(isZenQuizReflection(undefined)).toBe(false);
    });

    it('detects metadata-only reflections from button-only', async () => {
      const { isMetadataOnlyReflection, METADATA_ONLY_REFLECTION_PREFIX } = await import('./service');
      expect(METADATA_ONLY_REFLECTION_PREFIX).toBe('[Refleksi Metadata]');
      expect(isMetadataOnlyReflection(`${METADATA_ONLY_REFLECTION_PREFIX} Kondisi [Tenang & Fokus]`)).toBe(true);
      expect(isMetadataOnlyReflection(`   ${METADATA_ONLY_REFLECTION_PREFIX}Kondisi [Lelah]`)).toBe(true);
      expect(isMetadataOnlyReflection(`[Kondisi: Tenang] ${METADATA_ONLY_REFLECTION_PREFIX} Kondisi [Tenang & Fokus]`)).toBe(true);
      expect(isMetadataOnlyReflection('Belajar itu seperti bertani, butuh kesabaran.')).toBe(false);
      expect(isMetadataOnlyReflection(null)).toBe(false);
      expect(isMetadataOnlyReflection(undefined)).toBe(false);
    });

    it('never renders a quiz essay as the Cakrawala Batin compass quote', async () => {
      const { getHorizonDashboardData } = await import('./service');
      const quizAnswer = 'Closure adalah kemampuan fungsi inner mengakses outer lexical scope.';
      const genuineNote = 'Belajar itu seperti bertani, butuh kesabaran.';

      type StepResult = { data: unknown; error: unknown; count?: number };
      interface FluentStep {
        select(): FluentStep;
        eq(): FluentStep;
        neq(): FluentStep;
        order(): FluentStep;
        limit(): FluentStep;
        nullsFirst(): FluentStep;
        maybeSingle(): Promise<StepResult>;
        single(): Promise<StepResult>;
        then<TResult>(onFulfilled: (value: StepResult) => TResult): Promise<TResult>;
      }

      // Fluent step: chainable AND thenable so it works both for awaited chains
      // (e.g. recall_items) and terminal calls (maybeSingle/single).
      const step = (result: StepResult): FluentStep => {
        const self: FluentStep = {
          select: () => self,
          eq: () => self,
          neq: () => self,
          order: () => self,
          limit: () => self,
          nullsFirst: () => self,
          maybeSingle: () => Promise.resolve(result),
          single: () => Promise.resolve(result),
          then: (onFulfilled) => Promise.resolve(result).then(onFulfilled),
        };
        return self;
      };

      const byTable: Record<string, FluentStep> = {
        learners: step({ data: { id: 'learner-1', display_name: 'Budi' }, error: null }),
        whatsapp_identities: step({ data: null, error: null }),
        recall_items: step({ data: [], error: null }),
        missions: step({ data: [], error: null }),
        topics: step({ data: null, error: null, count: 0 }),
        reflections: step({
          data: [
            {
              id: 'r-quiz',
              reflection_notes: `[Refleksi Kuis Zen Focus] ${quizAnswer}`,
              created_at: '2026-09-17T10:00:00Z',
              energy_level: 4,
            },
            {
              id: 'r-real',
              reflection_notes: genuineNote,
              created_at: '2026-09-16T09:00:00Z',
              energy_level: 4,
            },
          ],
          count: 2,
          error: null,
        }),
      };

      const mockSupabase = {
        from: vi
          .fn()
          .mockImplementation((table: string) => byTable[table] || step({ data: null, error: null })),
      } as any;

      const data = await getHorizonDashboardData('auth-1', 'budi@example.com', mockSupabase, 'learner-1');

      // Sumber quote Cakrawala Batin adalah daily_compass_quotes harian, bukan
      // barisan reflections — quiz essay tidak akan pernah muncul di kartu.
      expect(data.compass.quote).toContain('Di bawah langit yang tak bertepi');
      expect(data.compass.quote).not.toContain('Closure adalah kemampuan');
      expect(data.emotionalDynamics).toHaveLength(1);
      expect(data.emotionalDynamics[0].noteSnippet).toContain('Belajar itu seperti bertani');
    });

    it('never renders a metadata-only condition note as the Cakrawala Batin compass quote', async () => {
      const { getHorizonDashboardData } = await import('./service');
      const genuineNote = 'Belajar itu seperti bertani, butuh kesabaran.';

      type StepResult = { data: unknown; error: unknown; count?: number };
      interface FluentStep {
        select(): FluentStep;
        eq(): FluentStep;
        neq(): FluentStep;
        order(): FluentStep;
        limit(): FluentStep;
        nullsFirst(): FluentStep;
        maybeSingle(): Promise<StepResult>;
        single(): Promise<StepResult>;
        then<TResult>(onFulfilled: (value: StepResult) => TResult): Promise<TResult>;
      }

      const step = (result: StepResult): FluentStep => {
        const self: FluentStep = {
          select: () => self,
          eq: () => self,
          neq: () => self,
          order: () => self,
          limit: () => self,
          nullsFirst: () => self,
          maybeSingle: () => Promise.resolve(result),
          single: () => Promise.resolve(result),
          then: (onFulfilled) => Promise.resolve(result).then(onFulfilled),
        };
        return self;
      };

      const byTable: Record<string, FluentStep> = {
        learners: step({ data: { id: 'learner-1', display_name: 'Budi' }, error: null }),
        whatsapp_identities: step({ data: null, error: null }),
        recall_items: step({ data: [], error: null }),
        missions: step({ data: [], error: null }),
        topics: step({ data: null, error: null, count: 0 }),
        reflections: step({
          data: [
            {
              id: 'r-meta',
              reflection_notes: '[Kondisi: Tenang] [Refleksi Metadata] Kondisi [Tenang & Fokus]',
              created_at: '2026-12-18T10:00:00Z',
              energy_level: 5,
            },
            {
              id: 'r-real',
              reflection_notes: genuineNote,
              created_at: '2026-12-17T09:00:00Z',
              energy_level: 4,
            },
          ],
          count: 2,
          error: null,
        }),
      };

      const mockSupabase = {
        from: vi
          .fn()
          .mockImplementation((table: string) => byTable[table] || step({ data: null, error: null })),
      } as unknown as Parameters<typeof getHorizonDashboardData>[2];

      const data = await getHorizonDashboardData('auth-1', 'budi@example.com', mockSupabase, 'learner-1');

      // Sumber quote Cakrawala Batin adalah daily_compass_quotes harian, bukan
      // barisan reflections — catatan metadata tidak akan pernah muncul di kartu.
      expect(data.compass.quote).toContain('Di bawah langit yang tak bertepi');
      expect(data.compass.quote).not.toContain('Kondisi');
      expect(data.emotionalDynamics).toHaveLength(1);
      expect(data.emotionalDynamics[0].noteSnippet).toContain('Belajar itu seperti bertani');
    });

    it('renders the stored daily quote row as the Cakrawala Batin quote', async () => {
      const { getHorizonDashboardData } = await import('./service');
      const { getWibDateAndMinutes } = await import('../ai/daily-quote');
      const today = getWibDateAndMinutes().dateStr;

      type StepResult = { data: unknown; error: unknown; count?: number };
      interface FluentStep {
        select(): FluentStep;
        eq(): FluentStep;
        neq(): FluentStep;
        order(): FluentStep;
        limit(): FluentStep;
        nullsFirst(): FluentStep;
        maybeSingle(): Promise<StepResult>;
        single(): Promise<StepResult>;
        then<TResult>(onFulfilled: (value: StepResult) => TResult): Promise<TResult>;
      }

      const step = (result: StepResult): FluentStep => {
        const self: FluentStep = {
          select: () => self,
          eq: () => self,
          neq: () => self,
          order: () => self,
          limit: () => self,
          nullsFirst: () => self,
          maybeSingle: () => Promise.resolve(result),
          single: () => Promise.resolve(result),
          then: (onFulfilled) => Promise.resolve(result).then(onFulfilled),
        };
        return self;
      };

      const byTable: Record<string, FluentStep> = {
        learners: step({ data: { id: 'learner-1', display_name: 'Budi' }, error: null }),
        whatsapp_identities: step({ data: null, error: null }),
        recall_items: step({ data: [], error: null }),
        missions: step({ data: [], error: null }),
        topics: step({ data: null, error: null, count: 0 }),
        reflections: step({
          data: [
            {
              id: 'r-chat',
              reflection_notes: '[Emosi: Stuck] [Analisis Hermes Web]: coba pecah lagi',
              created_at: '2026-12-20T03:00:00Z',
              energy_level: 4,
            },
          ],
          count: 1,
          error: null,
        }),
        daily_compass_quotes: step({
          data: [
            {
              quote_date: today,
              quote: 'Jadilah perubahan yang ingin engkau lihat di dunia.',
              attribution: 'Mahatma Gandhi',
            },
          ],
          error: null,
        }),
      };

      const mockSupabase = {
        from: vi
          .fn()
          .mockImplementation((table: string) => byTable[table] || step({ data: null, error: null })),
      } as unknown as Parameters<typeof getHorizonDashboardData>[2];

      const data = await getHorizonDashboardData('auth-1', 'budi@example.com', mockSupabase, 'learner-1');

      expect(data.compass.quote).toBe('“Jadilah perubahan yang ingin engkau lihat di dunia.”');
      expect(data.compass.attribution).toBe('Mahatma Gandhi');
      // baris hari ini mengunci generasi — client tidak boleh memicu AI lagi
      expect(data.compass.dailyQuotePending).toBeUndefined();
    });

    it('locks Module 02 at 0% with muted badge when Module 01 has not been passed', async () => {
      const { getHorizonDashboardData } = await import('./service');

      type StepResult = { data: unknown; error: unknown; count?: number };
      interface FluentStep {
        select(): FluentStep;
        eq(): FluentStep;
        neq(): FluentStep;
        order(): FluentStep;
        limit(): FluentStep;
        nullsFirst(): FluentStep;
        maybeSingle(): Promise<StepResult>;
        single(): Promise<StepResult>;
        then<TResult>(onFulfilled: (value: StepResult) => TResult): Promise<TResult>;
      }

      const step = (result: StepResult): FluentStep => {
        const self: FluentStep = {
          select: () => self,
          eq: () => self,
          neq: () => self,
          order: () => self,
          limit: () => self,
          nullsFirst: () => self,
          maybeSingle: () => Promise.resolve(result),
          single: () => Promise.resolve(result),
          then: (onFulfilled) => Promise.resolve(result).then(onFulfilled),
        };
        return self;
      };

      const byTable: Record<string, FluentStep> = {
        learners: step({ data: { id: 'learner-1', display_name: 'Budi' }, error: null }),
        whatsapp_identities: step({ data: null, error: null }),
        recall_items: step({ data: [], error: null }),
        missions: step({ data: [], error: null }),
        topics: step({
          data: {
            id: 'top-1',
            title: 'TypeScript Dasar',
            status: 'active',
            ai_modules: [
              { moduleNumber: '01', title: 'Pahami TypeScript' },
              { moduleNumber: '02', title: 'Praktik TypeScript' },
              { moduleNumber: '03', title: 'Ulas TypeScript' },
            ],
          },
          error: null,
          count: 1,
        }),
        module_evaluations: step({ data: null, error: null }), // stage1Passed = false
        proof_attempts: step({ data: { id: 'p-1', status: 'pending' }, error: null }), // alien proof exists
        reflections: step({ data: [], count: 0, error: null }),
      };

      const mockSupabase = {
        from: vi
          .fn()
          .mockImplementation((table: string) => byTable[table] || step({ data: null, error: null })),
      } as unknown as Parameters<typeof getHorizonDashboardData>[2];

      const data = await getHorizonDashboardData('auth-1', 'budi@example.com', mockSupabase, 'learner-1');

      const mod02 = data.pipeline.find((m) => m.moduleType === 'project');
      expect(mod02).toBeDefined();
      expect(mod02?.progressPercent).toBe(0); // MUST be 0%, not 75%!
      expect(mod02?.badgeLabel).toBe('Terkunci (Selesaikan Modul 01)');
      expect(mod02?.badgeVariant).toBe('muted'); // MUST be muted, not warning!
    });
  });
});


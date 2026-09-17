import { describe, it, expect, vi } from 'vitest';
import {
  createLearningTarget,
  activateBacklogTarget,
  submitProofAttempt,
  completeProofVerification,
  getVerifiedProofGallery,
  getHorizonDashboardData,
  getLearningPathsData,
} from './service';

describe('Simulasi Skenario End-to-End: Pembelajaran Mandiri (Tri-Nga)', () => {
  const mockAuthUserId = '00000000-0000-0000-0000-000000000001';
  const mockLearnerId = '11111111-1111-1111-1111-111111111111';

  // In-memory state store mimicking Supabase tables
  const dbState = {
    topics: [] as any[],
    missions: [] as any[],
    deals: [] as any[],
    proofAttempts: [] as any[],
    learners: [
      {
        id: mockLearnerId,
        display_name: 'Pembelajar Mandiri',
        xp_total: 450,
        streak_days: 14,
        locale: 'id-ID',
      },
    ],
    learnerAuthLinks: [
      {
        auth_user_id: mockAuthUserId,
        learner_id: mockLearnerId,
      },
    ],
  };

  const createMockSupabase = () => {
    return {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === 'learner_auth_links') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                is: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    limit: vi.fn().mockReturnValue({
                      maybeSingle: vi.fn().mockResolvedValue({
                        data: dbState.learnerAuthLinks[0],
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }

        if (table === 'learners') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                single: vi.fn().mockImplementation(() =>
                  Promise.resolve({ data: dbState.learners[0], error: null })
                ),
                maybeSingle: vi.fn().mockImplementation(() =>
                  Promise.resolve({ data: dbState.learners[0], error: null })
                ),
              }),
            }),
            update: vi.fn().mockImplementation((payload: any) => ({
              eq: vi.fn().mockImplementation((col: string, val: string) => {
                if (val === mockLearnerId) {
                  Object.assign(dbState.learners[0], payload);
                }
                return Promise.resolve({ data: null, error: null });
              }),
            })),
          };
        }

        if (table === 'topics') {
          return {
            insert: vi.fn().mockImplementation((payload: any) => {
              const newTopic = {
                id: `topic-${Date.now()}`,
                ...payload,
                created_at: new Date().toISOString(),
              };
              dbState.topics.push(newTopic);
              return {
                select: vi.fn().mockReturnValue({
                  single: vi.fn().mockResolvedValue({ data: newTopic, error: null }),
                }),
              };
            }),
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockImplementation((col: string, val: string) => {
                const topic = dbState.topics.find((t) => t.id === val) || dbState.topics[0] || null;
                return {
                  order: vi.fn().mockImplementation(() =>
                    Promise.resolve({ data: dbState.topics, error: null })
                  ),
                  single: vi.fn().mockImplementation(() =>
                    Promise.resolve({ data: topic, error: null })
                  ),
                  maybeSingle: vi.fn().mockImplementation(() =>
                    Promise.resolve({ data: topic, error: null })
                  ),
                };
              }),
            }),
          };
        }

        if (table === 'missions') {
          return {
            insert: vi.fn().mockImplementation((payload: any) => {
              const newMission = {
                id: `mission-${Date.now()}`,
                ...payload,
                created_at: new Date().toISOString(),
              };
              dbState.missions.push(newMission);
              return {
                select: vi.fn().mockReturnValue({
                  single: vi.fn().mockResolvedValue({ data: newMission, error: null }),
                }),
              };
            }),
            update: vi.fn().mockImplementation((payload: any) => {
              const applyUpdate = () => {
                dbState.missions.forEach((m) => Object.assign(m, payload));
              };
              const updateChain: any = {
                eq: vi.fn().mockImplementation((col: string, val: string) => {
                  const m = dbState.missions.find((x) => x[col] === val || x.id === val);
                  if (m) Object.assign(m, payload);
                  return updateChain;
                }),
                in: vi.fn().mockImplementation(() => {
                  applyUpdate();
                  return Promise.resolve({ data: null, error: null });
                }),
                then: (resolve: any) => {
                  applyUpdate();
                  return Promise.resolve({ data: null, error: null }).then(resolve);
                },
              };
              return updateChain;
            }),
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockImplementation((col: string, val: string) => {
                const selectChain: any = {
                  eq: vi.fn().mockImplementation(() => selectChain),
                  order: vi.fn().mockReturnValue({
                    limit: vi.fn().mockReturnValue({
                      maybeSingle: vi.fn().mockImplementation(() =>
                        Promise.resolve({ data: dbState.missions[0] || null, error: null })
                      ),
                      then: (resolve: any) =>
                        Promise.resolve({ data: dbState.missions, error: null }).then(resolve),
                    }),
                  }),
                  limit: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockImplementation(() =>
                      Promise.resolve({ data: dbState.missions[0] || null, error: null })
                    ),
                    then: (resolve: any) =>
                      Promise.resolve({ data: dbState.missions, error: null }).then(resolve),
                  }),
                  maybeSingle: vi.fn().mockImplementation(() =>
                    Promise.resolve({ data: dbState.missions[0] || null, error: null })
                  ),
                };
                return selectChain;
              }),
            }),
          };
        }

        if (table === 'deals') {
          return {
            insert: vi.fn().mockImplementation((payload: any) => {
              const newDeal = {
                id: `deal-${Date.now()}`,
                ...payload,
                created_at: new Date().toISOString(),
              };
              dbState.deals.push(newDeal);
              return Promise.resolve({ data: newDeal, error: null });
            }),
            update: vi.fn().mockImplementation((payload: any) => ({
              eq: vi.fn().mockImplementation((col: string, val: string) => {
                const deal = dbState.deals.find((d) => d.id === val);
                if (deal) Object.assign(deal, payload);
                return Promise.resolve({ data: deal, error: null });
              }),
            })),
          };
        }

        if (table === 'pipelines') {
          return {
            select: vi.fn().mockReturnValue({
              limit: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: 'pipe-default', account_id: 'acc-1' },
                  error: null,
                }),
              }),
            }),
          };
        }

        if (table === 'pipeline_stages') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                or: vi.fn().mockReturnValue({
                  limit: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: { id: 'stage-aksi-03' },
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          };
        }

        if (table === 'proof_attempts') {
          return {
            insert: vi.fn().mockImplementation((payload: any) => {
              const newProof = {
                id: `proof-${Date.now()}`,
                ...payload,
                status: 'uploaded',
                created_at: new Date().toISOString(),
              };
              dbState.proofAttempts.push(newProof);
              return {
                select: vi.fn().mockReturnValue({
                  single: vi.fn().mockResolvedValue({ data: newProof, error: null }),
                }),
              };
            }),
            update: vi.fn().mockImplementation((payload: any) => ({
              eq: vi.fn().mockImplementation((col: string, val: string) => {
                const proof = dbState.proofAttempts.find((p) => p.id === val);
                if (proof) Object.assign(proof, payload);
                return Promise.resolve({ data: proof, error: null });
              }),
            })),
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockReturnValue({
                  limit: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockImplementation(() =>
                      Promise.resolve({
                        data: dbState.proofAttempts[dbState.proofAttempts.length - 1] || null,
                        error: null,
                      })
                    ),
                    then: (resolve: any) =>
                      Promise.resolve({
                        data: dbState.proofAttempts,
                        error: null,
                      }).then(resolve),
                  }),
                }),
              }),
            }),
          };
        }

        // Generic fallback
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              limit: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
          }),
        };
      }),
    } as any;
  };

  it('menjalankan simulasi lengkap 6 tahap dari dekonstruksi topik hingga pencairan +150 XP', async () => {
    const mockSupabase = createMockSupabase();

    // =========================================================================
    // TAHAP 1: Ingestion & AI Chunking di Learning Paths
    // =========================================================================
    const topicPayload = {
      title: 'Arsitektur Distributed Agent dengan Nginx Reverse Proxy',
      description: 'Konfigurasi failover container Docker dan multi-stage build.',
      desiredOutcome: 'Docker compose live di VPS 4GB dan SSL aktif.',
    };

    const createdTopic = await createLearningTarget(mockAuthUserId, topicPayload, mockSupabase);
    expect(createdTopic).toBeDefined();
    expect(createdTopic.title).toBe(topicPayload.title);
    expect(dbState.topics).toHaveLength(1);

    // =========================================================================
    // TAHAP 2: Aktivasi Target Menjadi Sprint Aktif & Sinkronisasi ke Papan Aksi
    // =========================================================================
    const activatedMission = await activateBacklogTarget(
      mockAuthUserId,
      createdTopic.id,
      mockSupabase
    );

    expect(activatedMission).toBeDefined();
    expect(activatedMission.title).toContain(topicPayload.title);
    expect(activatedMission.status).toBe('awaiting_proof');
    expect(dbState.missions).toHaveLength(1);

    // Verifikasi otomatis deal dibuat di stage 03 Aksi Nyata
    expect(dbState.deals).toHaveLength(1);
    expect(dbState.deals[0].stage_id).toBe('stage-aksi-03');
    expect(dbState.deals[0].title).toContain(topicPayload.title);

    // =========================================================================
    // TAHAP 3 & 4: Unggah Bukti Fisik & Pemindaian Vision (3-Layer Proof)
    // =========================================================================
    const proofAttemptPayload = {
      missionId: activatedMission.id,
      mediaUrl: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c',
      notes: 'Tangkapan layar terminal docker ps dan topologi jaringan.',
    };

    const proofAttempt = await submitProofAttempt(
      mockAuthUserId,
      proofAttemptPayload,
      mockSupabase
    );

    expect(proofAttempt).toBeDefined();
    expect(proofAttempt.status).toBe('uploaded');
    expect(dbState.proofAttempts).toHaveLength(1);

    // =========================================================================
    // TAHAP 5 & 6: Uji Silang Sokratis, Verifikasi Tuntas, dan Reward +150 XP
    // =========================================================================
    const initialXp = dbState.learners[0].xp_total;
    const verificationResult = await completeProofVerification(
      mockAuthUserId,
      {
        proofAttemptId: proofAttempt.id,
        missionId: activatedMission.id,
        socraticAnswer:
          'Saya menggunakan Docker Compose untuk mengisolasi service reverse proxy dari OS host, mencegah konflik port.',
      },
      mockSupabase
    );

    expect(verificationResult.success).toBe(true);
    expect(verificationResult.status).toBe('verified');
    expect(verificationResult.awardedXp).toBe(150);

    // Verifikasi status misi dan proof di database berubah menjadi tuntas
    expect(dbState.proofAttempts[0].status).toBe('verified');
    expect(dbState.proofAttempts[0].socratic_answer).toBeDefined();
    expect(dbState.missions[0].status).toBe('completed');

    // Verifikasi penambahan total XP pengguna (+150 XP)
    expect(dbState.learners[0].xp_total).toBe(initialXp + 150);
  });
});

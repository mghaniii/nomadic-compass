import { NextResponse } from 'next/server';
import { learningSession, learningFailure } from '@/lib/nglakoni/server';
import { calculateEbbinghausRetention } from '@/lib/horizon/ebbinghaus';

export async function GET(request: Request) {
  try {
    const session = await learningSession(request);
    const learnerId = session.learnerId;
    const db = session.db;

    // Parallel fetch real stats and vault documents
    const [
      proofsRes,
      recallItemsRes,
      activeTopicRes,
      reflectionsRes,
      sourcesRes,
      chunksCountRes,
    ] = await Promise.all([
      db
        .from('proof_attempts')
        .select('id', { count: 'exact', head: true })
        .eq('learner_id', learnerId)
        .eq('status', 'verified'),
      db
        .from('recall_items')
        .select(
          'last_reviewed_at, created_at, stability_hours, retention_estimate'
        )
        .eq('learner_id', learnerId),
      db
        .from('topics')
        .select('id, title, desired_outcome')
        .eq('learner_id', learnerId)
        .eq('status', 'active')
        .order('last_activated_at', { ascending: false, nullsFirst: false })
        .limit(1)
        .maybeSingle(),
      db
        .from('reflections')
        .select('created_at')
        .eq('learner_id', learnerId)
        .order('created_at', { ascending: false })
        .limit(60),
      db
        .from('knowledge_sources')
        .select(
          'id, title, source_type, ingestion_status, embedding_model, created_at'
        )
        .eq('learner_id', learnerId)
        .order('created_at', { ascending: false })
        .limit(10),
      db
        .from('knowledge_chunks')
        .select('id', { count: 'exact', head: true })
        .eq('learner_id', learnerId),
    ]);

    // 1. Calculate Average Retention
    let averageRetention = 85; // default fallback if no recall items yet
    if (recallItemsRes.data && recallItemsRes.data.length > 0) {
      const sumRetention = recallItemsRes.data.reduce((acc, item) => {
        const decay = calculateEbbinghausRetention({
          lastReviewedAt: item.last_reviewed_at,
          createdAt: item.created_at,
          stabilityHours: item.stability_hours,
          baseRetention: item.retention_estimate,
        });
        return acc + decay.retentionPercent;
      }, 0);
      averageRetention = Math.round(sumRetention / recallItemsRes.data.length);
    }

    // 2. Calculate Active Streak
    let streakDays = 0;
    if (reflectionsRes.data && reflectionsRes.data.length > 0) {
      const dates = new Set(
        reflectionsRes.data.map(
          (r) => new Date(r.created_at).toISOString().split('T')[0]
        )
      );

      const today = new Date();
      const checkDate = new Date(today);

      // Check if today or yesterday has reflection
      const todayStr = checkDate.toISOString().split('T')[0];
      checkDate.setDate(checkDate.getDate() - 1);
      const yesterdayStr = checkDate.toISOString().split('T')[0];

      const startDate = dates.has(todayStr)
        ? today
        : dates.has(yesterdayStr)
          ? checkDate
          : null;

      if (startDate) {
        const cur = new Date(startDate);
        while (dates.has(cur.toISOString().split('T')[0])) {
          streakDays++;
          cur.setDate(cur.getDate() - 1);
        }
      }
    }

    // 3. Document Sources and Chunks mapping
    const sources = sourcesRes.data || [];
    const sourceIds = sources.map((s) => s.id);

    let chunksBySource: Record<string, number> = {};
    if (sourceIds.length > 0) {
      const { data: chunkRows } = await db
        .from('knowledge_chunks')
        .select('source_id')
        .in('source_id', sourceIds);

      if (chunkRows) {
        chunksBySource = chunkRows.reduce<Record<string, number>>(
          (acc, row) => {
            if (row.source_id) {
              acc[row.source_id] = (acc[row.source_id] || 0) + 1;
            }
            return acc;
          },
          {}
        );
      }
    }

    const formattedSources = sources.map((s) => ({
      id: s.id,
      title: s.title,
      sourceType: s.source_type,
      status: s.ingestion_status,
      embeddingModel: s.embedding_model,
      chunkCount: chunksBySource[s.id] || 0,
      createdAt: s.created_at,
    }));

    return NextResponse.json({
      success: true,
      data: {
        stats: {
          verifiedProofs: proofsRes.count ?? 0,
          averageRetention,
          streakDays,
          indexedDocuments: sources.length,
          indexedChunks: chunksCountRes.count ?? 0,
        },
        activeTopic: {
          id: activeTopicRes.data?.id ?? null,
          title: activeTopicRes.data?.title ?? 'Belum ada topik aktif',
          targetOutcome:
            activeTopicRes.data?.desired_outcome ??
            'Membangun pemahaman mandiri secara bertahap',
        },
        sources: formattedSources,
      },
    });
  } catch (error) {
    console.error('[profile/summary] error=', error);
    return learningFailure(error);
  }
}

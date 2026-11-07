import { NextResponse } from 'next/server';
import { z } from 'zod';
import { checkHermesApiHealth, isHermesWorkerEnabled } from '@/lib/hermes-health';
import { learningFailure, learningSession } from '@/lib/nglakoni/server';

const querySchema = z.object({
  topicId: z.string().uuid('topicId harus UUID valid'),
});

type WorkerStatus = 'healthy' | 'stale' | 'unknown' | 'disabled';

function workerStatus(enabled: boolean, lastHeartbeatAt: unknown): WorkerStatus {
  if (!enabled) return 'disabled';
  if (typeof lastHeartbeatAt !== 'string') return 'unknown';
  const heartbeatTime = Date.parse(lastHeartbeatAt);
  if (!Number.isFinite(heartbeatTime)) return 'unknown';
  // Satu evaluasi dapat berjalan sampai 140 detik; ambang ini mencegah worker
  // sehat ditandai stale ketika sedang menunggu provider.
  return Date.now() - heartbeatTime <= 180_000 ? 'healthy' : 'stale';
}

export async function GET(request: Request) {
  try {
    const session = await learningSession(request);
    const parsed = querySchema.safeParse({
      topicId: new URL(request.url).searchParams.get('topicId'),
    });
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || 'Parameter tidak valid' },
        { status: 400 }
      );
    }

    const enabled = isHermesWorkerEnabled();
    const [apiHealth, statusResult] = await Promise.all([
      enabled
        ? checkHermesApiHealth()
        : Promise.resolve({ status: 'offline' as const, checkedAt: new Date().toISOString() }),
      session.db.rpc('socratic_status', {
        p_user: session.userId,
        p_topic_id: parsed.data.topicId,
      }),
    ]);

    if (statusResult.error || !statusResult.data) {
      throw new Error('Status Hermes tidak tersedia');
    }

    const status = statusResult.data as Record<string, unknown>;
    return NextResponse.json({
      success: true,
      data: {
        enabled,
        apiStatus: apiHealth.status,
        workerStatus: workerStatus(enabled, status.lastHeartbeatAt),
        evaluationStatus: enabled ? status.evaluationStatus || 'awaiting_answer' : 'disabled',
        dialogueVersion: Number(status.dialogueVersion || 0),
        pendingJobs: Number(status.pendingJobs || 0),
        processingJobs: Number(status.processingJobs || 0),
        failedJobs: Number(status.failedJobs || 0),
        lastHeartbeatAt: typeof status.lastHeartbeatAt === 'string' ? status.lastHeartbeatAt : null,
        checkedAt: apiHealth.checkedAt,
      },
    });
  } catch (error) {
    return learningFailure(error);
  }
}

import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { runJobBatch } from '@/lib/durable-jobs/dispatcher';

const CRON_SECRET = () => process.env.CRON_SECRET || 'dev-secret';

// Triggered by an external scheduler (same pattern as /api/cron/outbox).
// Claims Next.js-owned durable jobs and processes them off the queue.
export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${CRON_SECRET()}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { error: 'Supabase service-role credentials are not configured' },
      { status: 500 }
    );
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  const workerId = `job-worker-${process.env.VERCEL_REGION || 'local'}-${Date.now()}`;

  try {
    const result = await runJobBatch(supabase, workerId, {
      lockSeconds: 120,
      maxBatch: 5,
    });

    if (result.failed > 0) {
      console.warn(`[Job Worker] batch finished with ${result.failed} failure(s)`);
    }

    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error('[Job Worker] Critical error:', errorMsg);
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}

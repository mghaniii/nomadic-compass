import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { claimOutboxEvents, dispatchOutboxToWhatsApp, completeOutboxEvent, failOutboxEvent } from '@/lib/durable-jobs/outbox';

const CRON_SECRET = process.env.CRON_SECRET || 'dev-secret';

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const workerId = `outbox-worker-${process.env.VERCEL_REGION || 'local'}-${Date.now()}`;

  try {
    // Claim up to 10 pending outbox events
    const events = await claimOutboxEvents(supabase, workerId, {
      lockSeconds: 60,
      maxBatch: 10,
    });

    if (events.length === 0) {
      return NextResponse.json({ success: true, processed: 0 });
    }

    let succeeded = 0;
    let failed = 0;

    for (const event of events) {
      try {
        const ok = await dispatchOutboxToWhatsApp(supabase, event);
        if (ok) {
          await completeOutboxEvent(supabase, event.id);
          succeeded++;
        } else {
          failed++;
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        console.error(`[Outbox Worker] Failed to process event ${event.id}:`, errorMsg);
        await failOutboxEvent(supabase, event.id, errorMsg);
        failed++;
      }
    }

    return NextResponse.json({ success: true, processed: events.length, succeeded, failed });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error('[Outbox Worker] Critical error:', errorMsg);
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
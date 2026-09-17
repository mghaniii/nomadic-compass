import { NextResponse } from 'next/server';
import { learningSession } from '@/lib/nglakoni/server';
import { createClient } from '@/lib/supabase/server';
import { getHorizonDashboardData, getDefaultHorizonDashboardData } from '@/lib/horizon/service';

export async function GET(request: Request) {
  try {
    const session = await learningSession(request).catch(() => null);

    if (!session) {
      // Graceful unauthenticated fallback for fast rendering
      const fallback = getDefaultHorizonDashboardData('Pembelajar');
      return NextResponse.json({ success: true, data: fallback });
    }

    const scoped = await createClient();
    const {
      data: { user },
    } = await scoped.auth.getUser();

    const data = await getHorizonDashboardData(
      session.userId,
      user?.email,
      session.db,
      session.learnerId
    );
    return NextResponse.json({ success: true, data });
  } catch (error) {
    const fallback = getDefaultHorizonDashboardData('Pembelajar');
    return NextResponse.json({
      success: true,
      data: fallback,
      warning: error instanceof Error ? error.message : 'Fallback data served',
    });
  }
}


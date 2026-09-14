import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getHorizonDashboardData, getDefaultHorizonDashboardData } from '@/lib/horizon/service';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: userErr,
    } = await supabase.auth.getUser();

    if (userErr || !user) {
      // Graceful unauthenticated fallback for fast rendering
      const fallback = getDefaultHorizonDashboardData('Alex');
      return NextResponse.json({ success: true, data: fallback });
    }

    const data = await getHorizonDashboardData(user.id, user.email, supabase);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    const fallback = getDefaultHorizonDashboardData('Alex');
    return NextResponse.json({
      success: true,
      data: fallback,
      warning: error instanceof Error ? error.message : 'Fallback data served',
    });
  }
}

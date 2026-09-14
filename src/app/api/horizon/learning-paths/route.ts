import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  getLearningPathsData,
  getDefaultLearningPathsData,
  createLearningTarget,
  activateBacklogTarget,
} from '@/lib/horizon/service';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: userErr,
    } = await supabase.auth.getUser();

    if (userErr || !user) {
      const fallback = getDefaultLearningPathsData('Alif');
      return NextResponse.json({ success: true, data: fallback });
    }

    const data = await getLearningPathsData(user.id, user.email, supabase);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    const fallback = getDefaultLearningPathsData('Alif');
    return NextResponse.json({
      success: true,
      data: fallback,
      warning: error instanceof Error ? error.message : 'Fallback data served',
    });
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: userErr,
    } = await supabase.auth.getUser();

    if (userErr || !user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized session' },
        { status: 401 }
      );
    }

    const body = await request.json();
    if (!body.title || typeof body.title !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Title is required' },
        { status: 400 }
      );
    }

    const created = await createLearningTarget(
      user.id,
      {
        title: body.title,
        description: body.description,
        desiredOutcome: body.desiredOutcome,
      },
      supabase
    );

    return NextResponse.json({ success: true, data: created });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create learning target',
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
    const user = data?.user;
    const learnerId = user?.id || 'default-learner';

    const body = await request.json();
    if (!body.targetId) {
      return NextResponse.json(
        { success: false, error: 'targetId is required' },
        { status: 400 }
      );
    }

    const activated = await activateBacklogTarget(learnerId, body.targetId, supabase);
    return NextResponse.json({ success: true, data: activated });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to activate target',
      },
      { status: 500 }
    );
  }
}


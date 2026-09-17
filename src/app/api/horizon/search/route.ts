import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { getOrCreateLearnerId } from '@/lib/horizon/service';
import { hybridSearchEngine } from '@/lib/ai/hybrid-search';

const FALLBACK_AUTH_ID = '00000000-0000-0000-0000-000000000001';

async function getDbAndLearner() {
  let authUserId = FALLBACK_AUTH_ID;
  let userEmail: string | undefined = undefined;

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      authUserId = user.id;
      userEmail = user.email;
    }
  } catch {
    // In preview or unauthenticated session
  }

  let dbClient: any;
  try {
    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
      dbClient = supabaseAdmin();
    } else {
      dbClient = await createClient();
    }
  } catch {
    dbClient = null;
  }

  let learnerId: string | null = null;
  if (dbClient) {
    try {
      learnerId = await getOrCreateLearnerId(authUserId, userEmail, dbClient);
    } catch {
      learnerId = null;
    }
  }

  return { dbClient, authUserId, learnerId };
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { query, matchThreshold, maxResults, forceExternal, internalOnly } = body;

    if (!query || typeof query !== 'string' || !query.trim()) {
      return NextResponse.json(
        { success: false, error: 'Query pencarian tidak boleh kosong.' },
        { status: 400 }
      );
    }

    const cleanQuery = query.trim().slice(0, 1000);
    const { dbClient, learnerId } = await getDbAndLearner();

    const searchResponse = await hybridSearchEngine.search({
      query: cleanQuery,
      learnerId: learnerId || undefined,
      supabaseClient: dbClient || undefined,
      matchThreshold: typeof matchThreshold === 'number' ? matchThreshold : 0.25,
      maxResults: typeof maxResults === 'number' ? maxResults : 5,
      forceExternal: Boolean(forceExternal),
      internalOnly: internalOnly !== undefined ? Boolean(internalOnly) : true,
    });

    return NextResponse.json({
      success: true,
      ...searchResponse,
    });
  } catch (err: unknown) {
    console.error('[API /api/horizon/search] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Terjadi kegagalan saat menjalankan pencarian semantik.',
      },
      { status: 500 }
    );
  }
}

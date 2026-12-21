import { NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/rate-limit';
import { learningFailure, learningSession } from '@/lib/nglakoni/server';
import {
  countNegativeStreak,
  decideDailyQuoteRefresh,
  generateDailyQuote,
  getWibDateAndMinutes,
  parseLatestEmotion,
  resolveWakeMinutes,
  type ReflectionStreakRow,
} from '@/lib/ai/daily-quote';

const QUOTE_FIELDS =
  'quote_date, quote, attribution, theme, trigger_event' as const;

interface DialogueTurn {
  role?: unknown;
  text?: unknown;
  timestamp?: unknown;
}

/**
 * Giliran percakapan hari ini dari dialogue_history topik aktif — bahan konteks
 * AI. Hanya teks pendek yang diambil: 6 giliran terakhir, masing-masing 200
 * karakter, cukup untuk tema tanpa mengirim seluruh riwayat ke gateway.
 */
async function fetchTodayTurns(
  db: Awaited<ReturnType<typeof learningSession>>['db'],
  learnerId: string,
  todayDateStr: string
): Promise<string[]> {
  const { data: activeTopic } = await db
    .from('topics')
    .select('id')
    .eq('learner_id', learnerId)
    .eq('status', 'active')
    .order('last_activated_at', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (!activeTopic?.id) return [];

  const { data: evalRow } = await db
    .from('module_evaluations')
    .select('dialogue_history')
    .eq('topic_id', activeTopic.id)
    .eq('learner_id', learnerId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const history = Array.isArray(evalRow?.dialogue_history)
    ? (evalRow!.dialogue_history as unknown[])
    : [];

  const turns: string[] = [];
  for (const item of history) {
    if (!item || typeof item !== 'object') continue;
    const turn = item as DialogueTurn;
    if (typeof turn.text !== 'string' || !turn.text.trim()) continue;
    if (typeof turn.timestamp !== 'string' && typeof turn.timestamp !== 'number') {
      continue;
    }
    if (getWibDateAndMinutes(new Date(turn.timestamp)).dateStr !== todayDateStr) {
      continue;
    }
    turns.push(turn.text.trim().slice(0, 200));
  }
  return turns.slice(-6);
}

/**
 * Generasi quote Cakrawala Batin harian (background, tidak menahan dashboard).
 * Idempoten: baris hari ini sudah ada → dikembalikan tanpa memanggil AI.
 * UNIQUE (learner_id, quote_date) menegakkan maks 1× sehari meski dua request
 * datang bersamaan — pemenang race dibaca kembali sebagai baris resmi.
 */
export async function POST(req: Request) {
  try {
    const session = await learningSession(req);

    const rateLimit = checkRateLimit(`daily-quote:${session.learnerId}`, {
      limit: 3,
      windowMs: 60_000,
    });
    if (!rateLimit.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Batas generasi quote harian tercapai. Tunggu sebentar.',
          resetInMs: rateLimit.reset - Date.now(),
        },
        { status: 429 }
      );
    }

    const today = getWibDateAndMinutes();
    const db = session.db;

    // 1. Idempotensi — baris hari ini sudah ada, kembalikan apa adanya
    const { data: existing } = await db
      .from('daily_compass_quotes')
      .select(QUOTE_FIELDS)
      .eq('learner_id', session.learnerId)
      .eq('quote_date', today.dateStr)
      .maybeSingle();
    if (existing) {
      return NextResponse.json({ success: true, data: existing });
    }

    // 2. Konteks keputusan (paralel): reflections terbaru, rencana sirkadian,
    //    jam aktif Settings — sumber yang sama dengan dashboard, agar tema yang
    //    dibangkitkan cocok dengan yang ditampilkan saat ini.
    const [reflectionsRes, planRes, learnerRes] = await Promise.all([
      db
        .from('reflections')
        .select('reflection_notes, difficulty_rating, energy_level')
        .eq('learner_id', session.learnerId)
        .order('created_at', { ascending: false })
        .limit(7),
      db
        .from('circadian_plans')
        .select('sleep_target')
        .eq('learner_id', session.learnerId)
        .eq('is_active', true)
        .maybeSingle(),
      db.from('learners').select('active_start_time').eq('id', session.learnerId).maybeSingle(),
    ]);

    const reflections = (reflectionsRes.data ?? []) as ReflectionStreakRow[];
    const negativeStreak = countNegativeStreak(reflections);
    const latestEmotion = parseLatestEmotion(reflections);
    const rawSleep = planRes.data?.sleep_target;
    const sleepTarget =
      typeof rawSleep === 'string' && /^\d{2}:\d{2}/.test(rawSleep)
        ? rawSleep.slice(0, 5)
        : null;
    const wakeMinutes = resolveWakeMinutes({
      planSleepTarget: sleepTarget,
      learnerActiveStart: learnerRes.data?.active_start_time ?? null,
    });

    // 3. Keputusan dihitung ulang server-side — client hanya mengatakan "perlu",
    //    bukan "tema apa". Bila ternyata belum waktunya, tolak diam-diam.
    const decision = decideDailyQuoteRefresh({
      hasTodayRow: false,
      negativeStreak,
      latestEmotion,
      nowMinutes: today.minutes,
      wakeMinutes,
    });
    if (!decision.shouldRefresh || !decision.theme || !decision.triggerEvent) {
      return NextResponse.json({ success: false, reason: 'not-due-yet' });
    }

    // 4. Bangkitkan & simpan. generateDailyQuote tidak pernah melempar —
    //    kegagalan gateway atau output invalid jatuh ke fallback deterministik.
    const recentTurns = await fetchTodayTurns(db, session.learnerId, today.dateStr);
    const candidate = await generateDailyQuote({
      theme: decision.theme,
      triggerEvent: decision.triggerEvent,
      recentTurns,
    });

    const { data: inserted, error } = await db
      .from('daily_compass_quotes')
      .insert({
        learner_id: session.learnerId,
        quote_date: today.dateStr,
        quote: candidate.quote,
        attribution: candidate.attribution,
        theme: candidate.theme,
        trigger_event: candidate.triggerEvent,
        provider: candidate.provider,
      })
      .select(QUOTE_FIELDS)
      .single();

    if (error) {
      if (error.code === '23505') {
        const { data: winner } = await db
          .from('daily_compass_quotes')
          .select(QUOTE_FIELDS)
          .eq('learner_id', session.learnerId)
          .eq('quote_date', today.dateStr)
          .maybeSingle();
        if (winner) {
          return NextResponse.json({ success: true, data: winner });
        }
      }
      console.error('[Daily Quote Save Error]', error);
      return NextResponse.json({ success: false });
    }

    return NextResponse.json({ success: true, data: inserted });
  } catch (error) {
    return learningFailure(error);
  }
}

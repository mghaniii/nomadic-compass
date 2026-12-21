import { aiGateway } from './gateway';
import type { EmotionalFrictionState } from '@/lib/horizon/types';

/**
 * Ambang sinyal negatif berurutan yang memicu quote Condition-triggered.
 * 1 = noise, 3 = pola. Konstanta bernama agar bisa dikalibrasi dari data
 * kolom trigger_event beberapa minggu setelah peluncuran.
 */
export const NEGATIVE_STREAK_THRESHOLD = 3;

/** Default jam bangun (menit sejak tengah malam) bila seluruh rantai fall back. */
export const DEFAULT_WAKE_MINUTES = 7 * 60;

export type DailyQuoteTheme = 'fresh' | 'stuck' | 'lelah' | 'overwhelmed';
export type DailyQuoteTrigger = 'morning_slot' | 'friction_streak';

export interface ReflectionStreakRow {
  difficulty_rating?: number | null;
  reflection_notes?: string | null;
  energy_level?: number | null;
}

/** Mode 'HH:MM' dipakai di service (dashboard) maupun route (generasi). */
export interface WibClock {
  dateStr: string;
  minutes: number;
}

/**
 * Tanggal & menit WIB saat ini. quote harian disimpan per hari WIB — pengguna
 * timezone manapun melihat pergantian quote di tengah malam WIB, konsisten
 * dengan seluruh UI dashboard yang sudah memakai Asia/Jakarta.
 */
export function getWibDateAndMinutes(now: Date = new Date()): WibClock {
  const parts = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value || '0';
  return {
    dateStr: `${part('year')}-${part('month')}-${part('day')}`,
    // Beberapa engine membalas "24" untuk tengah malam saat hour12: false.
    minutes: (parseInt(part('hour'), 10) % 24) * 60 + parseInt(part('minute'), 10),
  };
}

/**
 * Emosi terbaru dari barisan reflections — dipakai route generasi supaya
 * bertemu tema yang sama dengan keputusan di dashboard. Baris chat selalu
 * membawa tag [Emosi: ...]; bila hilang, energi rendah menandai Lelah.
 */
export function parseLatestEmotion(
  rows: ReflectionStreakRow[]
): EmotionalFrictionState {
  const latest = rows[0];
  if (!latest) return 'Tenang';
  const notes = latest.reflection_notes ?? '';
  const match = notes.match(/\[(?:Emosi|Kondisi):\s*(Tenang|Lelah|Overwhelmed|Stuck)\]/i);
  if (match) {
    const raw = match[1].toLowerCase();
    if (raw === 'lelah') return 'Lelah';
    if (raw === 'overwhelmed') return 'Overwhelmed';
    if (raw === 'stuck') return 'Stuck';
    return 'Tenang';
  }
  if ((latest.energy_level ?? 4) <= 2) return 'Lelah';
  return 'Tenang';
}

export interface WakeChainInput {
  /** sleep_target rencana sirkadian tersimpan, format 'HH:MM'. */
  planSleepTarget?: string | null;
  /** learners.active_start_time dari form Settings, format 'HH:MM' atau 'HH:MM:SS'. */
  learnerActiveStart?: string | null;
}

export interface DailyQuoteDecisionInput {
  hasTodayRow: boolean;
  negativeStreak: number;
  latestEmotion: EmotionalFrictionState;
  nowMinutes: number;
  wakeMinutes: number;
}

export interface DailyQuoteDecision {
  shouldRefresh: boolean;
  theme?: DailyQuoteTheme;
  triggerEvent?: DailyQuoteTrigger;
}

export interface DailyQuoteContext {
  theme: DailyQuoteTheme;
  triggerEvent: DailyQuoteTrigger;
  /** Giliran percakapan terakhir (sudah dipotong) sebagai bahan konteks AI. */
  recentTurns: string[];
}

export interface DailyQuoteCandidate {
  quote: string;
  attribution: string;
  theme: DailyQuoteTheme;
  triggerEvent: DailyQuoteTrigger;
  provider: string;
}

const HHMM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/**
 * Jam bangun dari rantai: sleep_target rencana + 8 jam → jam aktif Settings → 07:00.
 * Pembungkus 24 jam wajib — target tidur 22:00 menghasilkan bangun 06:00 keesokan
 * harinya, bukan "30:00" yang menabrak kegiatan pagi.
 */
export function resolveWakeMinutes({
  planSleepTarget,
  learnerActiveStart,
}: WakeChainInput): number {
  if (planSleepTarget && HHMM_PATTERN.test(planSleepTarget)) {
    return (toMinutes(planSleepTarget) + 8 * 60) % 1440;
  }
  if (learnerActiveStart) {
    const hhmm = learnerActiveStart.slice(0, 5);
    if (HHMM_PATTERN.test(hhmm)) return toMinutes(hhmm);
  }
  return DEFAULT_WAKE_MINUTES;
}

const emotionToTheme = (emotion: EmotionalFrictionState): DailyQuoteTheme => {
  switch (emotion) {
    case 'Lelah':
      return 'lelah';
    case 'Overwhelmed':
      return 'overwhelmed';
    case 'Stuck':
      return 'stuck';
    default:
      // Streak digenjot oleh difficulty_rating = 4 (cognitive friction) tanpa tag
      // emosi — gesekan nalar setara "Butuh Penyelarasan Nalar".
      return 'stuck';
  }
};

/**
 * Menghitung berapa banyak baris reflections terbaru yang bersinyal negatif secara
 * berurutan. Satu baris dianggap negatif bila difficulty_rating = 4 (bendera
 * cognitive_friction_detected dari chat route) ATAU membawa tag emosi negatif.
 * Baris Tenang pertama menghentikan rantai — osilasi Stuck→Tenang→Stuck hanya
 * menghasilkan streak pendek, bukan quote baru.
 */
export function countNegativeStreak(rows: ReflectionStreakRow[]): number {
  let streak = 0;
  for (const row of rows) {
    const friction = row.difficulty_rating === 4;
    const notes = row.reflection_notes ?? '';
    const negativeEmotion = /\[(?:Emosi|Kondisi):\s*(?:Lelah|Overwhelmed|Stuck)\]/i.test(
      notes
    );
    if (friction || negativeEmotion) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

/**
 * Keputusan murni: perlu atau tidaknya quote baru untuk hari ini.
 * hasTodayRow mengunci (UNIQUE constraint di DB), streak ≥ ambang menimpa
 * slot pagi, slot pagi hanya setelah jam bangun.
 */
export function decideDailyQuoteRefresh(
  input: DailyQuoteDecisionInput
): DailyQuoteDecision {
  if (input.hasTodayRow) return { shouldRefresh: false };
  if (input.negativeStreak >= NEGATIVE_STREAK_THRESHOLD) {
    return {
      shouldRefresh: true,
      theme: emotionToTheme(input.latestEmotion),
      triggerEvent: 'friction_streak',
    };
  }
  if (input.nowMinutes >= input.wakeMinutes) {
    return { shouldRefresh: true, theme: 'fresh', triggerEvent: 'morning_slot' };
  }
  return { shouldRefresh: false };
}

const FALLBACK_QUOTES: Record<DailyQuoteTheme, string> = {
  stuck: 'Kebuntuan nalar bukanlah kegagalan; itu adalah tanda bahwa peta lamamu sudah habis, dan pikiranmu sedang bersiap membentuk pemahaman baru yang lebih mendalam.',
  lelah: 'Berhenti sejenak bukanlah kekalahan; itu adalah cara otak menganyam pemahaman menjadi kebijaksanaan sejati.',
  overwhelmed: 'Tutup sepuluh tab yang berisik. Fokuslah pada satu hembusan nafas dan satu baris penalaran yang ada di hadapanmu saat ini.',
  fresh: 'Di bawah langit yang tak bertepi, belajarlah bukan untuk mengalahkan dunia, melainkan untuk menemukan pijakan diri.',
};

const FALLBACK_ATTRIBUTION = 'Catatan Peziarah Pengetahuan • Ruang Hening';

const THEME_GUIDANCE: Record<DailyQuoteTheme, string> = {
  fresh: 'pembelajar baru saja memulai harinya dalam keadaan tenang dan siap menerima sintesis',
  stuck: 'pembelajar tiga kali berturut-turut menemui kebuntuan nalar (Stuck)',
  lelah: 'pembelajar tiga kali berturut-turut menunjukkan kelelahan (Lelah)',
  overwhelmed: 'pembelajar tiga kali berturut-turut merasa terbebani oleh hal yang terlalu banyak (Overwhelmed)',
};

const cleanQuoteText = (raw: string): string =>
  raw
    .replace(/^["“]+|["”]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const hasEmoji = (text: string): boolean =>
  /\p{Extended_Pictographic}/u.test(text);

interface ParsedQuotePayload {
  quote: string;
  attribution: string;
}

/**
 * Validasi output AI sebelum dipercaya. Kutipan wajib satu kalimat padat
 * (10–160 karakter), memiliki atribusi yang tidak kosong, dan bebas emoji.
 */
export function validateDailyQuotePayload(
  parsed: unknown
): ParsedQuotePayload | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const raw = parsed as Record<string, unknown>;
  if (typeof raw.quote !== 'string' || typeof raw.attribution !== 'string') {
    return null;
  }
  const quote = cleanQuoteText(raw.quote);
  const attribution = cleanQuoteText(raw.attribution);
  if (quote.length < 10 || quote.length > 160) return null;
  if (attribution.length === 0 || attribution.length > 60) return null;
  if (hasEmoji(quote) || hasEmoji(attribution)) return null;
  return { quote, attribution };
}

function buildFallback(
  theme: DailyQuoteTheme,
  triggerEvent: DailyQuoteTrigger
): DailyQuoteCandidate {
  return {
    quote: FALLBACK_QUOTES[theme],
    attribution: FALLBACK_ATTRIBUTION,
    theme,
    triggerEvent,
    provider: 'daily-quote-fallback',
  };
}

/**
 * Meminta satu kalimat renungan harian kepada Hermes Web. Anti-halusinasi:
 * prompt mewajibkan kutipan nyata & terkenal dengan atribusi benar, atau jatuh
 * ke suara orisinal proyek ("Catatan Peziarah Pengetahuan") bila AI ragu.
 * Output yang gagal validasi (tidak ada atribusi, ada emoji, kepanjangan)
 * maupun kegagalan gateway seluruhnya → fallback deterministik per tema.
 */
export async function generateDailyQuote(
  context: DailyQuoteContext
): Promise<DailyQuoteCandidate> {
  const turns = context.recentTurns.slice(-6);
  const transcript = turns.length
    ? turns.map((t, i) => `(${i + 1}) ${t}`).join('\n')
    : 'Tidak ada percakapan hari ini.';

  const prompt = `[Konteks Pembelajar Nomadic Compass]
- Kondisi saat ini: ${THEME_GUIDANCE[context.theme]}
- Pemicu quote: ${context.triggerEvent === 'friction_streak' ? 'pola sinyal negatif berurutan' : 'slot pagi setelah bangun tidur'}
- Cuplikan percakapan terakhir hari ini:
${transcript}

Tugas Anda sebagai Hermes Web (Nous Research Agent):
Hasilkan SATU kalimat renungan Bahasa Indonesia yang menyentuh dan menyertai pembelajar pada kondisi di atas. Kandidat utama adalah kutipan nyata dan terkenal dari tokoh atau penulis (dengan atribusi nama yang benar — jangan mengarang nama tokoh atau kata-katanya). Jika Anda tidak yakin 100% pada keaslian sebuah kutipan, jangan menggunakannya; tulislah sintesis orisinal dengan atribusi "Catatan Peziarah Pengetahuan • Ruang Hening".

Aturan ketat: satu kalimat, 10 sampai 160 karakter, DILARANG MENGGUNAKAN EMOJI, tanpa tanda kutip di sekitar kalimat.

Kembalikan HANYA JSON valid:
{ "quote": "<satu kalimat>", "attribution": "<nama tokoh atau Catatan Peziarah Pengetahuan • Ruang Hening>" }`;

  try {
    const aiResponse = await aiGateway.chat({
      messages: [
        {
          role: 'system',
          content:
            'Anda adalah Hermes Web dari Nomadic Compass. Balas HANYA dengan JSON valid sesuai skema yang diminta, dalam Bahasa Indonesia, dan DILARANG MENGGUNAKAN EMOJI.',
        },
        { role: 'user', content: prompt },
      ],
      maxTokens: 220,
      temperature: 0.6,
      responseFormat: { type: 'json_object' },
      timeoutMs: 8000,
    });

    if (aiResponse.content) {
      const cleaned = aiResponse.content.replace(/```json\n?|```/g, '').trim();
      const parsed = validateDailyQuotePayload(JSON.parse(cleaned));
      if (parsed) {
        return {
          quote: parsed.quote,
          attribution: parsed.attribution,
          theme: context.theme,
          triggerEvent: context.triggerEvent,
          provider: aiResponse.provider || 'nous-hermes-gateway',
        };
      }
    }
  } catch (err) {
    console.warn('[daily-quote] Fallback ke quote deterministik:', err);
  }

  return buildFallback(context.theme, context.triggerEvent);
}

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { aiGateway } from './gateway';
import {
  NEGATIVE_STREAK_THRESHOLD,
  countNegativeStreak,
  decideDailyQuoteRefresh,
  generateDailyQuote,
  getWibDateAndMinutes,
  parseLatestEmotion,
  resolveWakeMinutes,
  validateDailyQuotePayload,
  type DailyQuoteContext,
} from './daily-quote';

vi.mock('./gateway', () => ({
  aiGateway: { chat: vi.fn() },
}));

const chatMock = vi.mocked(aiGateway.chat);

beforeEach(() => {
  vi.clearAllMocks();
});

const frictionRow = (notes = '[Analisis Hermes Web]: coba turunkan lagi') => ({
  difficulty_rating: 4 as const,
  reflection_notes: notes,
});

const emotionRow = (emotion: string) => ({
  difficulty_rating: 2 as const,
  reflection_notes: `[Emosi: ${emotion}] [Calm: 40%] [Analisis Hermes Web]: pelan-pelan`,
});

const calmRow = () => emotionRow('Tenang');

describe('countNegativeStreak', () => {
  it('default ke ambang 3', () => {
    expect(NEGATIVE_STREAK_THRESHOLD).toBe(3);
  });

  it('tidak menghitung apa-apa saat belum ada reflections', () => {
    expect(countNegativeStreak([])).toBe(0);
  });

  it('menghitung difficulty_rating = 4 (cognitive friction) sebagai sinyal negatif', () => {
    expect(countNegativeStreak([frictionRow(), frictionRow(), frictionRow()])).toBe(3);
  });

  it('menghitung tag emosi negatif meski difficulty normal', () => {
    expect(countNegativeStreak([emotionRow('Stuck'), emotionRow('Lelah')])).toBe(2);
  });

  it('menghentikan rantai di baris Tenang pertama', () => {
    // Urutan dari terbaru: negatif, negatif, tenang, negatif → 2
    const rows = [frictionRow(), frictionRow(), calmRow(), frictionRow()];
    expect(countNegativeStreak(rows)).toBe(2);
  });

  it('mengabaikan tag emosi Tenang dan Kondisi negatif campuran', () => {
    expect(
      countNegativeStreak([{ difficulty_rating: 3, reflection_notes: '[Kondisi: Overwhelmed] banyak sekali' }])
    ).toBe(1);
    expect(
      countNegativeStreak([{ difficulty_rating: 3, reflection_notes: '[Kondisi: Tenang] baik-baik saja' }])
    ).toBe(0);
  });
});

describe('decideDailyQuoteRefresh', () => {
  it('mengunci saat baris hari ini sudah ada — bahkan dengan streak negatif', () => {
    const decision = decideDailyQuoteRefresh({
      hasTodayRow: true,
      negativeStreak: 5,
      latestEmotion: 'Stuck',
      nowMinutes: 9 * 60,
      wakeMinutes: 7 * 60,
    });
    expect(decision.shouldRefresh).toBe(false);
    expect(decision.theme).toBeUndefined();
  });

  it('streak mencapai ambang → tema sesuai emosi terbaru (Stuck)', () => {
    const decision = decideDailyQuoteRefresh({
      hasTodayRow: false,
      negativeStreak: 3,
      latestEmotion: 'Stuck',
      nowMinutes: 6 * 60, // belum jam bangun
      wakeMinutes: 7 * 60,
    });
    expect(decision).toEqual({
      shouldRefresh: true,
      theme: 'stuck',
      triggerEvent: 'friction_streak',
    });
  });

  it('streak dari difficulty_rating tanpa tag emosi → tema tetap stuck', () => {
    const decision = decideDailyQuoteRefresh({
      hasTodayRow: false,
      negativeStreak: 4,
      latestEmotion: 'Tenang',
      nowMinutes: 6 * 60,
      wakeMinutes: 7 * 60,
    });
    expect(decision.theme).toBe('stuck');
    expect(decision.triggerEvent).toBe('friction_streak');
  });

  it('streak 3 dengan emosi Lelah dan Overwhelmed → tema masing-masing', () => {
    for (const [emotion, theme] of [
      ['Lelah', 'lelah'],
      ['Overwhelmed', 'overwhelmed'],
    ] as const) {
      const decision = decideDailyQuoteRefresh({
        hasTodayRow: false,
        negativeStreak: 3,
        latestEmotion: emotion,
        nowMinutes: 22 * 60,
        wakeMinutes: 7 * 60,
      });
      expect(decision).toEqual({
        shouldRefresh: true,
        theme,
        triggerEvent: 'friction_streak',
      });
    }
  });

  it('streak di bawah ambang → tidak picu (2 = noise, 3 = pola)', () => {
    const decision = decideDailyQuoteRefresh({
      hasTodayRow: false,
      negativeStreak: 2,
      latestEmotion: 'Stuck',
      nowMinutes: 6 * 60,
      wakeMinutes: 7 * 60,
    });
    expect(decision.shouldRefresh).toBe(false);
  });

  it('belum jam bangun dan tidak ada pola → baris kemarin dipakai', () => {
    const decision = decideDailyQuoteRefresh({
      hasTodayRow: false,
      negativeStreak: 0,
      latestEmotion: 'Tenang',
      nowMinutes: 6 * 60,
      wakeMinutes: 7 * 60,
    });
    expect(decision.shouldRefresh).toBe(false);
  });

  it('sudah lewat jam bangun tanpa pola → quote pagi segar', () => {
    const decision = decideDailyQuoteRefresh({
      hasTodayRow: false,
      negativeStreak: 0,
      latestEmotion: 'Tenang',
      nowMinutes: 8 * 60,
      wakeMinutes: 7 * 60,
    });
    expect(decision).toEqual({
      shouldRefresh: true,
      theme: 'fresh',
      triggerEvent: 'morning_slot',
    });
  });
});

describe('resolveWakeMinutes', () => {
  it('rencana sirkadian menang: 22:00 + 8 jam = 06:00 keesokan hari', () => {
    expect(resolveWakeMinutes({ planSleepTarget: '22:00' })).toBe(6 * 60);
  });

  it('membungkus tengah malam: 23:00 + 8 jam = 07:00, bukan 31:00', () => {
    expect(resolveWakeMinutes({ planSleepTarget: '23:00' })).toBe(7 * 60);
  });

  it('jatuh ke jam aktif Settings ketika tidak ada rencana', () => {
    expect(resolveWakeMinutes({ learnerActiveStart: '06:30:00' })).toBe(6 * 60 + 30);
  });

  it('default 07:00 bila seluruh rantai kosong', () => {
    expect(resolveWakeMinutes({})).toBe(7 * 60);
  });

  it('rencana lebih priorit daripada Settings', () => {
    expect(
      resolveWakeMinutes({ planSleepTarget: '23:00', learnerActiveStart: '05:00' })
    ).toBe(7 * 60);
  });

  it('format tidak valid dilompati ke sumber berikutnya', () => {
    expect(resolveWakeMinutes({ planSleepTarget: '30:00', learnerActiveStart: '09:00' })).toBe(
      9 * 60
    );
  });
});

describe('validateDailyQuotePayload', () => {
  it('menerima payload valid dan menyingkirkan tanda kutip', () => {
    const result = validateDailyQuotePayload({
      quote: '“Jadilah perubahan yang ingin engkau lihat.”',
      attribution: 'Mahatma Gandhi',
    });
    expect(result).toEqual({
      quote: 'Jadilah perubahan yang ingin engkau lihat.',
      attribution: 'Mahatma Gandhi',
    });
  });

  it('menolak tanpa atribusi (anti-halusinasi tokoh)', () => {
    expect(
      validateDailyQuotePayload({ quote: 'Sebuah kalimat panjang yang valid.', attribution: '' })
    ).toBeNull();
  });

  it('menolak kutipan yang terlalu pendek atau kepanjangan', () => {
    expect(validateDailyQuotePayload({ quote: 'Singkat.', attribution: 'Tokoh' })).toBeNull();
    const panjang = 'kata '.repeat(40).trim();
    expect(
      validateDailyQuotePayload({ quote: panjang, attribution: 'Tokoh' })
    ).toBeNull();
  });

  it('menolak emoji', () => {
    expect(
      validateDailyQuotePayload({ quote: 'Tenang dan terus melangkah 🌅', attribution: 'Tokoh' })
    ).toBeNull();
  });

  it('menolak tipe salah', () => {
    expect(validateDailyQuotePayload(null)).toBeNull();
    expect(validateDailyQuotePayload({ quote: 123 })).toBeNull();
  });
});

describe('getWibDateAndMinutes', () => {
  it('mengonversi UTC ke WIB (UTC+7)', () => {
    const clock = getWibDateAndMinutes(new Date('2026-12-20T00:30:00Z'));
    expect(clock.dateStr).toBe('2026-12-20');
    expect(clock.minutes).toBe(7 * 60 + 30);
  });

  it('bergulir ke tanggal berikutnya saat WIB lewat tengah malam', () => {
    const clock = getWibDateAndMinutes(new Date('2026-12-20T17:30:00Z'));
    expect(clock.dateStr).toBe('2026-12-21');
    expect(clock.minutes).toBe(30);
  });

  it('menit tepat di tengah malam WIB = 0, bukan 24 jam', () => {
    const clock = getWibDateAndMinutes(new Date('2026-12-20T17:00:00Z'));
    expect(clock.dateStr).toBe('2026-12-21');
    expect(clock.minutes).toBe(0);
  });
});

describe('parseLatestEmotion', () => {
  it('mengambil tag emosi dari baris terbaru', () => {
    expect(parseLatestEmotion([emotionRow('Stuck')])).toBe('Stuck');
    expect(parseLatestEmotion([emotionRow('Tenang')])).toBe('Tenang');
  });

  it('mengabaikan tag pada baris yang lebih lama', () => {
    const rows = [calmRow(), emotionRow('Stuck')];
    expect(parseLatestEmotion(rows)).toBe('Tenang');
  });

  it('energi rendah tanpa tag → Lelah', () => {
    expect(
      parseLatestEmotion([{ difficulty_rating: 2, reflection_notes: 'biasa saja', energy_level: 2 }])
    ).toBe('Lelah');
  });

  it('tanpa baris sama sekali → Tenang', () => {
    expect(parseLatestEmotion([])).toBe('Tenang');
  });
});

describe('generateDailyQuote', () => {
  const context: DailyQuoteContext = {
    theme: 'fresh',
    triggerEvent: 'morning_slot',
    recentTurns: ['Aku ingin paham prisma schema', 'Mari kita mulai dari relasinya'],
  };

  it('memakai hasil AI valid dan mencatat providernya', async () => {
    chatMock.mockResolvedValue({
      content: JSON.stringify({
        quote: 'Pemahaman datang kepada orang yang bersabar menapaki tangga pertama.',
        attribution: 'Catatan Peziarah Pengetahuan • Ruang Hening',
      }),
      provider: 'gemini' as const,
      model: 'gemini-2.0-flash',
      latencyMs: 500,
    });

    const quote = await generateDailyQuote(context);

    expect(quote.quote).toContain('Pemahaman datang');
    expect(quote.attribution).toBe('Catatan Peziarah Pengetahuan • Ruang Hening');
    expect(quote.provider).toBe('gemini');
    expect(quote.theme).toBe('fresh');
    expect(chatMock).toHaveBeenCalledOnce();
  });

  it('AI tanpa atribusi → fallback deterministik per tema', async () => {
    chatMock.mockResolvedValue({
      content: JSON.stringify({ quote: 'Sebuah kalimat renungan yang cukup panjang.', attribution: '' }),
      provider: 'groq' as const,
      model: 'm',
      latencyMs: 5,
    });

    const quote = await generateDailyQuote({ ...context, theme: 'lelah' });

    expect(quote.provider).toBe('daily-quote-fallback');
    expect(quote.theme).toBe('lelah');
    expect(quote.quote).toContain('Berhenti sejenak bukanlah kekalahan');
  });

  it('AI membalas emoji → fallback deterministik', async () => {
    chatMock.mockResolvedValue({
      content: JSON.stringify({ quote: 'Tenang saja 🌅', attribution: 'Tokoh Fiktif' }),
      provider: 'groq' as const,
      model: 'm',
      latencyMs: 5,
    });

    const quote = await generateDailyQuote({ ...context, theme: 'overwhelmed' });

    expect(quote.provider).toBe('daily-quote-fallback');
    expect(quote.quote).toContain('Tutup sepuluh tab yang berisik');
  });

  it('AI kepanjangan → fallback deterministik', async () => {
    chatMock.mockResolvedValue({
      content: JSON.stringify({
        quote: 'kata '.repeat(50).trim(),
        attribution: 'Tokoh',
      }),
      provider: 'groq' as const,
      model: 'm',
      latencyMs: 5,
    });

    const quote = await generateDailyQuote({ ...context, theme: 'stuck' });

    expect(quote.provider).toBe('daily-quote-fallback');
    expect(quote.quote).toContain('Kebuntuan nalar bukanlah kegagalan');
  });

  it('AI error total → fallback tetap menjaga tema & pemicu', async () => {
    chatMock.mockRejectedValue(new Error('Semua provider AI gagal'));

    const quote = await generateDailyQuote({
      theme: 'stuck',
      triggerEvent: 'friction_streak',
      recentTurns: [],
    });

    expect(quote.provider).toBe('daily-quote-fallback');
    expect(quote.triggerEvent).toBe('friction_streak');
    expect(quote.quote).toContain('Kebuntuan nalar bukanlah kegagalan');
  });

  it('payload bukan JSON → fallback', async () => {
    chatMock.mockResolvedValue({
      content: 'Tentu, ini renungan untuk harimu: bersabarlah.',
      provider: 'groq' as const,
      model: 'm',
      latencyMs: 5,
    });

    const quote = await generateDailyQuote(context);

    expect(quote.provider).toBe('daily-quote-fallback');
  });
});

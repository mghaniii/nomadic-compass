import { aiGateway } from './gateway';

export interface RoutineActivityInput {
  name: string;
  start: string;
  end: string;
}

export interface CircadianPlanInput {
  template: string;
  activities: RoutineActivityInput[];
  microDurationMinutes: number;
  sleepTarget: string;
}

export interface RecommendedSlot {
  label: string;
  start: string;
  end: string;
}

export interface HealthGuard {
  time: string;
  label: string;
}

export interface CircadianPlan {
  slots: RecommendedSlot[];
  healthGuards: HealthGuard[];
  providerUsed: string;
}

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

const toHHMM = (mins: number): string => {
  const wrapped = ((Math.round(mins) % 1440) + 1440) % 1440;
  return [
    String(Math.floor(wrapped / 60)).padStart(2, '0'),
    String(wrapped % 60).padStart(2, '0'),
  ].join(':');
};

const isValidTime = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{2}:\d{2}$/.test(value);

// Asumsi biologis standar: bangun 8 jam setelah target tidur
const WAKE_OFFSET_MINUTES = 8 * 60;
// Wind-down dimulai 2 jam sebelum target tidur
const WINDDOWN_OFFSET_MINUTES = 120;

function deterministicPlan(
  input: CircadianPlanInput
): Omit<CircadianPlan, 'providerUsed'> {
  const dur = input.microDurationMinutes;
  const sleepMins = toMinutes(input.sleepTarget);
  const wakeMins = sleepMins + WAKE_OFFSET_MINUTES;
  const windDownMins = sleepMins - WINDDOWN_OFFSET_MINUTES;

  const busy = input.activities
    .map((a) => ({ start: toMinutes(a.start), end: toMinutes(a.end) }))
    .filter((b) => b.end > b.start)
    .sort((a, b) => a.start - b.start);

  // Kumpulkan jendela bebas: pagi (bangun → kegiatan pertama), sela antar
  // kegiatan, dan sore (kegiatan terakhir → wind-down)
  type Window = { start: number; end: number };
  const windows: Window[] = [];

  if (busy.length === 0) {
    windows.push({ start: wakeMins, end: windDownMins });
  } else {
    windows.push({ start: wakeMins, end: busy[0].start });
    for (let i = 0; i < busy.length - 1; i++) {
      windows.push({ start: busy[i].end, end: busy[i + 1].start });
    }
    windows.push({ start: busy[busy.length - 1].end, end: windDownMins });
  }

  const free = windows.filter((w) => w.end - w.start >= dur);
  const pickIn = (from: number, to: number) =>
    free.find((w) => w.start >= from && w.start < to);

  const morning = pickIn(toMinutes('05:00'), toMinutes('12:00'));
  const evening =
    pickIn(toMinutes('16:00'), toMinutes('23:59')) ||
    pickIn(toMinutes('12:00'), toMinutes('16:00'));

  const buildSlot = (
    window: Window | undefined,
    label: string
  ): RecommendedSlot | null => {
    if (!window) return null;
    const start = Math.max(window.start, wakeMins);
    return {
      label,
      start: toHHMM(start),
      end: toHHMM(start + dur),
    };
  };

  const slots: RecommendedSlot[] = [
    buildSlot(morning, `Slot 1: Belajar Mikro Pagi (${dur} Mins)`),
    buildSlot(evening, `Slot 2: Belajar Mikro Sore (${dur} Mins)`),
  ].filter((s): s is RecommendedSlot => s !== null);

  // Jika tidak ada jendela pagi/sore yang cukup, ambil jendela pertama apa adanya
  if (slots.length === 0 && free.length > 0) {
    slots.push({
      label: `Slot 1: Belajar Mikro (${dur} Mins)`,
      start: toHHMM(free[0].start),
      end: toHHMM(free[0].start + dur),
    });
  }

  return {
    slots,
    healthGuards: [
      { time: toHHMM(windDownMins), label: '(Wind-down Alert)' },
      { time: input.sleepTarget, label: '(Quiet Hours DND Lock)' },
    ],
  };
}

function normalizePlan(parsed: unknown): Omit<CircadianPlan, 'providerUsed'> | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const raw = parsed as Record<string, unknown>;

  const rawSlots = Array.isArray(raw.slots) ? raw.slots : [];
  const slots: RecommendedSlot[] = [];
  for (const s of rawSlots.slice(0, 4)) {
    if (!s || typeof s !== 'object') return null;
    const slot = s as Record<string, unknown>;
    if (typeof slot.label !== 'string' || !slot.label.trim()) return null;
    if (!isValidTime(slot.start) || !isValidTime(slot.end)) return null;
    if (toMinutes(slot.end) <= toMinutes(slot.start)) return null;
    slots.push({ label: slot.label.trim(), start: slot.start, end: slot.end });
    if (slots.length === 2) break;
  }
  if (slots.length === 0) return null;

  const rawGuards = Array.isArray(raw.healthGuards) ? raw.healthGuards : [];
  const healthGuards: HealthGuard[] = [];
  for (const g of rawGuards.slice(0, 4)) {
    if (!g || typeof g !== 'object') return null;
    const guard = g as Record<string, unknown>;
    if (typeof guard.label !== 'string' || !guard.label.trim()) return null;
    if (!isValidTime(guard.time)) return null;
    healthGuards.push({ time: guard.time, label: guard.label.trim() });
    if (healthGuards.length === 2) break;
  }
  if (healthGuards.length === 0) return null;

  return { slots, healthGuards };
}

/**
 * Meminta rekomendasi slot belajar mikro kepada Pamong Sirkadian Hermes.
 * Fail-Closed: jika AI gagal atau output tidak valid, kembali ke rencana
 * deterministik dari jendela waktu luang rutinitas.
 */
export async function recommendCircadianPlan(
  input: CircadianPlanInput
): Promise<CircadianPlan> {
  const activitiesLine = input.activities
    .map((a) => `${a.name} ${a.start}-${a.end}`)
    .join('; ');

  const promptContext = `[Konteks Pembelajar Nomadic Compass]
- Template Rutinitas: ${input.template}
- Kegiatan Hari Ini (WIB): ${activitiesLine}
- Target Jam Tidur Malam: ${input.sleepTarget} WIB
- Durasi Belajar Mikro yang Diinginkan: ${input.microDurationMinutes} Menit

Tugas Anda sebagai Pamong Sirkadian Hermes:
Cari 2 slot waktu luang TERBAIK untuk belajar mikro sesuai durasi yang diminta. Prioritaskan pagi hari dan jeda antar kegiatan, hindari mengganggu kebutuhan biologis (makan, istirahat, transisi) dan jangan pernah menyentuh 2 jam sebelum target tidur.

Kembalikan HANYA JSON valid:
{
  "slots": [
    { "label": "Slot 1: Belajar Mikro Pagi (${input.microDurationMinutes} Mins)", "start": "HH:MM", "end": "HH:MM" },
    { "label": "Slot 2: Belajar Mikro Sore (${input.microDurationMinutes} Mins)", "start": "HH:MM", "end": "HH:MM" }
  ],
  "healthGuards": [
    { "time": "HH:MM", "label": "(Wind-down Alert)" },
    { "time": "HH:MM", "label": "(Quiet Hours DND Lock)" }
  ]
}`;

  try {
    const aiResponse = await aiGateway.chat({
      messages: [
        {
          role: 'system',
          content:
            'Anda adalah Pamong Sirkadian Hermes (Nous Research Agent) dari Nomadic Compass. Balas HANYA dengan JSON valid sesuai skema yang diminta, dalam Bahasa Indonesia, dan DILARANG MENGGUNAKAN EMOJI.',
        },
        { role: 'user', content: promptContext },
      ],
      maxTokens: 500,
      temperature: 0.3,
      timeoutMs: 9000,
    });

    if (aiResponse.content) {
      const cleaned = aiResponse.content.replace(/```json\n?|```/g, '').trim();
      const parsed = JSON.parse(cleaned);
      const normalized = normalizePlan(parsed);
      if (normalized) {
        return { ...normalized, providerUsed: aiResponse.provider || 'nous-hermes-gateway' };
      }
    }
  } catch (err) {
    console.warn('[circadian-planner] Fallback ke rencana deterministik:', err);
  }

  return { ...deterministicPlan(input), providerUsed: 'circadian-planner-local' };
}

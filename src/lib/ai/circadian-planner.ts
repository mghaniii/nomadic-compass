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
  /** Zona berangkat sebelum setiap kegiatan (menit). Default 20. */
  prepMinutes?: number;
}

export interface RecommendedSlot {
  label: string;
  start: string;
  end: string;
  note?: string;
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
// Zona berangkat default sebelum setiap kegiatan (dapat diatur pengguna)
const DEFAULT_LEAD_MINUTES = 20;
// Transisi setelah kegiatan selesai: makan, jalan, pindah ruang
const COOLDOWN_MINUTES = 10;

interface BusyBlock {
  name: string;
  start: number;
  end: number;
}

// Satu-satunya sumber perhitungan batas biologis. Pembungkus 24 jam wajib
// diterapkan di sini — tanpanya target tidur 22:00 menghasilkan jam bangun
// "30:00" (1800 menit) yang dirender toHHMM sebagai 06:00 dan menabrak
// kegiatan pagi pengguna.
function resolveSleepBoundaries(sleepTarget: string): {
  wakeMins: number;
  windDownMins: number;
} {
  const sleepMins = toMinutes(sleepTarget);
  return {
    wakeMins: (sleepMins + WAKE_OFFSET_MINUTES) % 1440,
    windDownMins: ((sleepMins - WINDDOWN_OFFSET_MINUTES) % 1440 + 1440) % 1440,
  };
}

function toBusyBlocks(activities: RoutineActivityInput[]): BusyBlock[] {
  return activities
    .map((a) => ({
      name: a.name.trim(),
      start: toMinutes(a.start),
      end: toMinutes(a.end),
    }))
    .filter((b) => b.end > b.start);
}

function resolvePrepMinutes(input: CircadianPlanInput): number {
  const prep = input.prepMinutes ?? DEFAULT_LEAD_MINUTES;
  return Math.max(0, Math.min(Math.round(prep), 120));
}

/**
 * Kegiatan menempati lebih dari rentang waktunya: manusia butuh waktu
 * berangkat sebelumnya dan transisi sesudahnya. Tiap blok dilebarkan dengan
 * zona penyangga itu, lalu blok yang saling tumpang tindih digabung agar
 * jendela bebas tidak tersisa dalam potongan yang tak terpakai.
 */
function expandBusyWithBuffers(
  busy: BusyBlock[],
  lead: number,
  cooldown: number
): BusyBlock[] {
  const expanded = busy
    .map((b) => ({
      name: b.name,
      start: b.start - lead,
      end: b.end + cooldown,
    }))
    .sort((a, b) => a.start - b.start);

  const merged: BusyBlock[] = [];
  for (const block of expanded) {
    const last = merged[merged.length - 1];
    if (last && block.start <= last.end) {
      last.end = Math.max(last.end, block.end);
    } else {
      merged.push({ ...block });
    }
  }
  return merged;
}

function dayPartLabel(startMin: number): string {
  const hour = Math.floor((((startMin % 1440) + 1440) % 1440) / 60);
  if (hour < 11) return 'Pagi';
  if (hour < 15) return 'Siang';
  if (hour < 18) return 'Sore';
  return 'Malam';
}

function formatGapMinutes(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  const hours = Math.floor(safe / 60);
  const minutes = safe % 60;
  if (hours === 0) return `${minutes} menit`;
  if (minutes === 0) return `${hours} jam`;
  return `${hours} jam ${minutes} menit`;
}

/**
 * Label dan alasan slot dibangun dari rutinitas pengguna sendiri, bukan
 * nomor slot generik, agar pengguna tahu mengapa suatu waktu dipilih.
 */
export function describeSlotPlacement(
  slot: RecommendedSlot,
  busy: BusyBlock[],
  dur: number,
  wakeMins: number,
  windDownMins: number,
  lead: number,
  cooldown: number
): { label: string; note: string } {
  const start = toMinutes(slot.start);
  const end = toMinutes(slot.end);
  const part = dayPartLabel(start);

  if (busy.length === 0) {
    return {
      label: `${part}, Hari Bebas`,
      note: `Tidak ada kegiatan terdaftar — ${dur} menit belajar mikro bisa dimulai kapan saja sebelum jam tenang.`,
    };
  }

  const next = busy.find((b) => b.start >= end);
  const prev = [...busy].sort((a, b) => b.end - a.end).find((b) => b.end <= start);
  const usableStart = prev ? prev.end + cooldown : wakeMins;
  const usableEnd = next ? next.start - lead : windDownMins;
  const usable = Math.max(0, usableEnd - usableStart);
  const longgar = usable >= dur * 3;

  if (!prev) {
    return {
      label: `${part}, sebelum ${next?.name || 'kegiatan pertama'}`,
      note: `Waktu luang ${formatGapMinutes(usable)} dari bangun sampai bersiap ke ${next?.name || 'kegiatan'} — cukup untuk satu sesi ${dur} menit.`,
    };
  }

  if (!next) {
    return {
      label: `${part}, setelah ${prev.name}`,
      note: `Waktu luang ${formatGapMinutes(usable)} setelah ${prev.name} sebelum jam tenang — cukup untuk satu sesi ${dur} menit tanpa mengganggu tidur.`,
    };
  }

  return {
    label: `Sela: ${prev.name} → ${next.name}`,
    note: longgar
      ? `Waktu luang ${formatGapMinutes(usable)} antara ${prev.name} dan ${next.name} — longgar untuk belajar ${dur} menit tanpa tergesa-gesa.`
      : `Waktu luang ${formatGapMinutes(usable)} antara ${prev.name} dan ${next.name} — pas untuk satu sesi ${dur} menit sebelum lanjut.`,
  };
}

function deterministicPlan(
  input: CircadianPlanInput
): Omit<CircadianPlan, 'providerUsed'> {
  const dur = input.microDurationMinutes;
  const { wakeMins, windDownMins } = resolveSleepBoundaries(input.sleepTarget);
  const lead = resolvePrepMinutes(input);

  const busy = toBusyBlocks(input.activities);
  const guarded = expandBusyWithBuffers(busy, lead, COOLDOWN_MINUTES);

  // Kumpulkan jendela bebas: pagi (bangun → kegiatan pertama), sela antar
  // kegiatan, dan sore (kegiatan terakhir → wind-down) — semuanya diukur
  // dari blok yang sudah dilebarkan zona berangkat/transisinya, lalu
  // dipotong dengan jendela terjaga agar tidak menggeser waktu tidur.
  type Window = { start: number; end: number };
  const windows: Window[] = [];

  if (guarded.length === 0) {
    windows.push({ start: wakeMins, end: windDownMins });
  } else {
    windows.push({ start: wakeMins, end: guarded[0].start });
    for (let i = 0; i < guarded.length - 1; i++) {
      windows.push({ start: guarded[i].end, end: guarded[i + 1].start });
    }
    windows.push({ start: guarded[guarded.length - 1].end, end: windDownMins });
  }

  const awake = windows.map((w) => ({
    start: Math.max(w.start, wakeMins),
    end: Math.min(w.end, windDownMins),
  }));
  const free = awake.filter((w) => w.end - w.start >= dur);
  const pickIn = (from: number, to: number) =>
    free.find((w) => w.start >= from && w.start < to);

  const morning = pickIn(toMinutes('05:00'), toMinutes('12:00'));
  const evening =
    pickIn(toMinutes('16:00'), toMinutes('23:59')) ||
    pickIn(toMinutes('12:00'), toMinutes('16:00'));

  const buildSlot = (window: Window | undefined): RecommendedSlot | null => {
    if (!window) return null;
    return {
      label: '',
      start: toHHMM(window.start),
      end: toHHMM(window.start + dur),
    };
  };

  const stampSlot = (window: Window | undefined): RecommendedSlot | null => {
    const slot = buildSlot(window);
    if (!slot) return null;
    return {
      ...slot,
      ...describeSlotPlacement(
        slot, busy, dur, wakeMins, windDownMins, lead, COOLDOWN_MINUTES
      ),
    };
  };

  const slots: RecommendedSlot[] = [
    stampSlot(morning),
    stampSlot(evening),
  ].filter((s): s is RecommendedSlot => s !== null);

  // Jika tidak ada jendela pagi/sore yang cukup, ambil jendela pertama apa adanya
  if (slots.length === 0 && free.length > 0) {
    const fallbackSlot = stampSlot(free[0]);
    if (fallbackSlot) slots.push(fallbackSlot);
  }

  return {
    slots,
    healthGuards: [
      { time: toHHMM(windDownMins), label: '(Wind-down Alert)' },
      { time: input.sleepTarget, label: '(Quiet Hours DND Lock)' },
    ],
  };
}

interface PlanValidationContext {
  /** Kegiatan mentah dengan nama — sumber label kontekstual */
  busy: BusyBlock[];
  /** Kegiatan yang sudah dilebarkan zona berangkat/transisi — sumber validasi */
  guarded: BusyBlock[];
  dur: number;
  wakeMins: number;
  windDownMins: number;
  lead: number;
  cooldown: number;
}

// Format JSON yang benar belum menjamin slot masuk akal. Slot AI wajib
// berdurasi persis seperti permintaan, tidak menempuki zona berangkat
// kegiatan, dan berada di jendela terjaga; satu pelanggaran → seluruh
// rencana AI ditolak dan sistem jatuh ke rencana deterministik.
function slotIsValid(
  slot: RecommendedSlot,
  context: PlanValidationContext
): boolean {
  const start = toMinutes(slot.start);
  const end = toMinutes(slot.end);
  if (end - start !== context.dur) return false;
  if (context.guarded.some((b) => start < b.end && end > b.start)) return false;
  if (
    context.wakeMins < context.windDownMins &&
    (start < context.wakeMins || end > context.windDownMins)
  )
    return false;
  return true;
}

function normalizePlan(
  parsed: unknown,
  context: PlanValidationContext
): Omit<CircadianPlan, 'providerUsed'> | null {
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
    const candidate: RecommendedSlot = {
      label: slot.label.trim(),
      start: slot.start,
      end: slot.end,
    };
    if (!slotIsValid(candidate, context)) return null;
    slots.push({
      ...candidate,
      ...describeSlotPlacement(
        candidate,
        context.busy,
        context.dur,
        context.wakeMins,
        context.windDownMins,
        context.lead,
        context.cooldown
      ),
    });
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
  const { wakeMins, windDownMins } = resolveSleepBoundaries(input.sleepTarget);
  const lead = resolvePrepMinutes(input);
  const busy = toBusyBlocks(input.activities);
  const guarded = expandBusyWithBuffers(busy, lead, COOLDOWN_MINUTES);

  const activitiesLine = input.activities
    .map((a) => `${a.name} ${a.start}-${a.end}`)
    .join('; ');

  const promptContext = `[Konteks Pembelajar Nomadic Compass]
- Template Rutinitas: ${input.template}
- Kegiatan Hari Ini (WIB): ${activitiesLine}
- Target Jam Tidur Malam: ${input.sleepTarget} WIB
- Asumsi Bangun Tidur: ${toHHMM(wakeMins)} WIB (8 jam setelah target tidur)
- Durasi Belajar Mikro yang Diinginkan: ${input.microDurationMinutes} Menit
- Zona Waktu Bersiap: ${lead} menit sebelum setiap kegiatan & ${COOLDOWN_MINUTES} menit setelahnya

Tugas Anda sebagai Pamong Sirkadian Hermes:
Cari 2 slot waktu luang TERBAIK untuk belajar mikro sesuai durasi yang diminta. Prioritaskan pagi hari dan jeda antar kegiatan yang benar-benar longgar, hindari mengganggu kebutuhan biologis (makan, istirahat, transisi) dan jangan pernah menyentuh 2 jam sebelum target tidur.

Batasan keras: setiap slot wajib berdurasi persis ${input.microDurationMinutes} menit, harus berakhir paling lambat ${lead} menit sebelum kegiatan berikutnya dimulai, baru boleh dimulai ${COOLDOWN_MINUTES} menit setelah kegiatan sebelumnya berakhir, harus dimulai setelah ${toHHMM(wakeMins)} (jam bangun), dan selesai sebelum ${toHHMM(windDownMins)} (mulai wind-down).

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
      const normalized = normalizePlan(parsed, {
        busy,
        guarded,
        dur: input.microDurationMinutes,
        wakeMins,
        windDownMins,
        lead,
        cooldown: COOLDOWN_MINUTES,
      });
      if (normalized) {
        return { ...normalized, providerUsed: aiResponse.provider || 'nous-hermes-gateway' };
      }
    }
  } catch (err) {
    console.warn('[circadian-planner] Fallback ke rencana deterministik:', err);
  }

  return { ...deterministicPlan(input), providerUsed: 'circadian-planner-local' };
}

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { aiGateway } from './gateway';
import {
  recommendCircadianPlan,
  type CircadianPlanInput,
} from './circadian-planner';

vi.mock('./gateway', () => ({
  aiGateway: { chat: vi.fn() },
}));

const chatMock = vi.mocked(aiGateway.chat);

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

// Skenario persis laporan pengguna: kegiatan dimulai 06:00, target tidur
// 22:00 (jam bangun 06:00), durasi mikro 20 menit.
const schoolDayInput: CircadianPlanInput = {
  template: 'Pelajar SMA',
  activities: [
    { name: 'Sekolah', start: '06:00', end: '15:00' },
    { name: 'Les / Ekstrakurikuler', start: '15:30', end: '17:00' },
  ],
  microDurationMinutes: 20,
  sleepTarget: '22:00',
};

const noAIDay = async (input: CircadianPlanInput) => {
  chatMock.mockRejectedValue(new Error('Semua provider AI gagal'));
  return recommendCircadianPlan(input);
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Rencana deterministik (fallback fail-closed)', () => {
  it('tidak pernah menempatkan slot di atas kegiatan pengguna (repro laporan bug)', async () => {
    const plan = await noAIDay(schoolDayInput);

    expect(plan.providerUsed).toBe('circadian-planner-local');
    expect(plan.slots.length).toBeGreaterThan(0);

    // Gejala yang dilaporkan: "Slot 2: Belajar Mikro Sore 06:00 - 06:20"
    expect(
      plan.slots.find((s) => s.start === '06:00' && s.end === '06:20')
    ).toBeUndefined();

    for (const slot of plan.slots) {
      for (const activity of schoolDayInput.activities) {
        const tumpangTindih =
          toMinutes(slot.start) < toMinutes(activity.end) &&
          toMinutes(slot.end) > toMinutes(activity.start);
        expect(tumpangTindih).toBe(false);
      }
    }
  });

  it('memberi slot pada jendela bebas yang sebenarnya (17:10 ke atas, setelah zona berangkat)', async () => {
    const plan = await noAIDay(schoolDayInput);

    expect(plan.slots.map((s) => s.start)).toContain('17:10');
    expect(plan.slots[0].end).toBe('17:30');
  });

  it('slot tidak pernah masuk jendela wind-down (2 jam sebelum target tidur)', async () => {
    const plan = await noAIDay(schoolDayInput);

    for (const slot of plan.slots) {
      expect(toMinutes(slot.end)).toBeLessThanOrEqual(toMinutes('20:00'));
    }
    expect(plan.healthGuards[0].time).toBe('20:00');
    expect(plan.healthGuards[1].time).toBe('22:00');
  });

  it('target tidur 01:00 tidak menghapus jendela sore', async () => {
    const plan = await noAIDay({
      template: 'Pekerja',
      activities: [{ name: 'Bekerja', start: '09:00', end: '17:00' }],
      microDurationMinutes: 20,
      sleepTarget: '01:00',
    });

    // Sebelum perbaikan, wind-down dihitung -60 menit sehingga semua
    // jendela sore dibuang dan pengguna tidak mendapat slot sama sekali.
    expect(plan.slots.length).toBeGreaterThan(0);
    expect(plan.healthGuards[0].time).toBe('23:00');
    expect(plan.healthGuards[1].time).toBe('01:00');
  });

  it('tidak pernah memulai slot sebelum jam bangun', async () => {
    // Bangun 06:00 (22:00 + 8 jam); celah 05:00-06:00 bukan waktu belajar.
    const plan = await noAIDay({
      template: 'Pelajar SMA',
      activities: [
        { name: 'Ibadah subuh', start: '04:30', end: '05:00' },
        { name: 'Sekolah', start: '06:00', end: '15:00' },
      ],
      microDurationMinutes: 20,
      sleepTarget: '22:00',
    });

    for (const slot of plan.slots) {
      expect(toMinutes(slot.start)).toBeGreaterThanOrEqual(toMinutes('06:00'));
    }
  });

  it('tetap memberi slot meski tidak ada kegiatan terdaftar', async () => {
    const plan = await noAIDay({
      ...schoolDayInput,
      activities: [],
    });

    expect(plan.slots.length).toBeGreaterThan(0);
    expect(plan.slots[0].start).toBe('06:00');
  });

  it('repro laporan: slot 07:30 ditolak karena menginvas zona berangkat kelas 08:00', async () => {
    // Pengguna uji coba template Mahasiswa mendapat 07:30-07:50 dari AI —
    // jam itu mahasiswa sedang dalam perjalanan ke kampus.
    const collegeDay: CircadianPlanInput = {
      template: 'Mahasiswa',
      activities: [
        { name: 'Perkuliahan', start: '08:00', end: '14:00' },
        { name: 'Belajar Mandiri', start: '19:00', end: '21:00' },
      ],
      microDurationMinutes: 20,
      sleepTarget: '23:00',
    };

    chatMock.mockResolvedValue({
      content: JSON.stringify({
        slots: [
          { label: 'Slot 1: Belajar Mikro Pagi (20 Mins)', start: '07:30', end: '07:50' },
          { label: 'Slot 2: Belajar Mikro Sore (20 Mins)', start: '14:30', end: '14:50' },
        ],
        healthGuards: [
          { time: '21:00', label: '(Wind-down Alert)' },
          { time: '23:00', label: '(Quiet Hours DND Lock)' },
        ],
      }),
      provider: 'groq' as const,
      model: 'openai/gpt-oss-120b',
      latencyMs: 320,
    });

    const plan = await recommendCircadianPlan(collegeDay);

    // Satu slot melanggar zona berangkat → seluruh rencana AI ditolak
    expect(plan.providerUsed).toBe('circadian-planner-local');
    expect(plan.slots.find((s) => s.start === '07:30')).toBeUndefined();

    // Fallback deterministik: bangun 07:00 (23:00 + 8j) → slot pagi
    // 07:00-07:20 (selesai sebelum zona berangkat 07:40) dan slot sore
    // 14:10-14:30 di sela panjang.
    expect(plan.slots.map((s) => s.start)).toEqual(['07:00', '14:10']);
    for (const slot of plan.slots) {
      // tidak satupun menapak zona berangkat 07:40-08:00
      const diZonaBerangkat =
        toMinutes(slot.start) < toMinutes('08:00') &&
        toMinutes(slot.end) > toMinutes('07:40');
      expect(diZonaBerangkat).toBe(false);
    }
  });

  it('label dan alasan slot dibangun dari nama kegiatan sendiri', async () => {
    const plan = await noAIDay({
      template: 'Mahasiswa',
      activities: [
        { name: 'Perkuliahan', start: '08:00', end: '14:00' },
        { name: 'Belajar Mandiri', start: '19:00', end: '21:00' },
      ],
      microDurationMinutes: 20,
      sleepTarget: '23:00',
    });

    expect(plan.slots[0].label).toContain('sebelum Perkuliahan');
    expect(plan.slots[1].label).toContain('Sela: Perkuliahan → Belajar Mandiri');
    expect(plan.slots[1].note).toContain('longgar');
  });

  it('menggabungkan kegiatan yang saling menempel — tidak ada slot di tengahnya', async () => {
    const plan = await noAIDay({
      template: 'Mahasiswa',
      activities: [
        { name: 'Sekolah', start: '08:00', end: '09:30' },
        { name: 'Praktikum', start: '09:00', end: '11:00' },
      ],
      microDurationMinutes: 15,
      sleepTarget: '23:00',
    });

    expect(plan.slots.length).toBeGreaterThan(0);
    for (const slot of plan.slots) {
      // zona gabungan kedua kegiatan: 07:40 (08:00 - 20) s.d. 11:10 (11:00 + 10)
      const diZonaGabungan =
        toMinutes(slot.start) < toMinutes('11:10') &&
        toMinutes(slot.end) > toMinutes('07:40');
      expect(diZonaGabungan).toBe(false);
      // tetap dalam jendela terjaga: bangun 07:00 sampai wind-down 21:00
      expect(toMinutes(slot.start)).toBeGreaterThanOrEqual(toMinutes('07:00'));
      expect(toMinutes(slot.end)).toBeLessThanOrEqual(toMinutes('21:00'));
    }
  });
});

describe('Output AI', () => {
  const validAiResponse = (slots: Array<{ label: string; start: string; end: string }>) => ({
    content: JSON.stringify({
      slots,
      healthGuards: [
        { time: '20:00', label: '(Wind-down Alert)' },
        { time: '22:00', label: '(Quiet Hours DND Lock)' },
      ],
    }),
    provider: 'groq' as const,
    model: 'openai/gpt-oss-120b',
    latencyMs: 320,
  });

  it('menerima slot AI yang valid apa adanya', async () => {
    chatMock.mockResolvedValue(
      validAiResponse([
        { label: 'Slot 1: Belajar Mikro Sore (20 Mins)', start: '17:30', end: '17:50' },
        { label: 'Slot 2: Belajar Mikro Sore (20 Mins)', start: '18:30', end: '18:50' },
      ])
    );

    const plan = await recommendCircadianPlan(schoolDayInput);

    expect(plan.providerUsed).toBe('groq');
    expect(plan.slots).toHaveLength(2);
    expect(plan.slots.map((s) => s.start)).toEqual(['17:30', '18:30']);
  });

  it('mengizinkan slot menempel awal kegiatan saat prep 0, menolak saat 20', async () => {
    const baseInput: CircadianPlanInput = {
      template: 'Mahasiswa',
      activities: [{ name: 'Perkuliahan', start: '08:00', end: '14:00' }],
      microDurationMinutes: 20,
      sleepTarget: '23:00',
    };

    chatMock.mockResolvedValue(
      validAiResponse([
        { label: 'Slot 1: Belajar Mikro Pagi (20 Mins)', start: '07:40', end: '08:00' },
      ])
    );

    const tanpaBuffer = await recommendCircadianPlan({ ...baseInput, prepMinutes: 0 });
    expect(tanpaBuffer.providerUsed).toBe('groq');

    const denganBuffer = await recommendCircadianPlan({ ...baseInput, prepMinutes: 20 });
    expect(denganBuffer.providerUsed).toBe('circadian-planner-local');
    expect(denganBuffer.slots.find((s) => s.start === '07:40')).toBeUndefined();
  });

  it('menolak slot AI yang bertabrakan dengan kegiatan', async () => {
    chatMock.mockResolvedValue(
      validAiResponse([
        { label: 'Slot 1: Belajar Mikro Pagi (20 Mins)', start: '06:00', end: '06:20' },
        { label: 'Slot 2: Belajar Mikro Sore (20 Mins)', start: '17:00', end: '17:20' },
      ])
    );

    const plan = await recommendCircadianPlan(schoolDayInput);

    expect(plan.providerUsed).toBe('circadian-planner-local');
    expect(plan.slots.find((s) => s.start === '06:00')).toBeUndefined();
  });

  it('menolak slot AI yang berdurasi tidak sesuai permintaan', async () => {
    chatMock.mockResolvedValue(
      validAiResponse([
        { label: 'Slot 1: Belajar Mikro Pagi (20 Mins)', start: '17:00', end: '17:45' },
      ])
    );

    const plan = await recommendCircadianPlan(schoolDayInput);

    expect(plan.providerUsed).toBe('circadian-planner-local');
  });

  it('menolak slot AI yang dimulai sebelum jam bangun', async () => {
    chatMock.mockResolvedValue(
      validAiResponse([
        { label: 'Slot 1: Belajar Mikro Pagi (20 Mins)', start: '05:30', end: '05:50' },
      ])
    );

    const plan = await recommendCircadianPlan(schoolDayInput);

    expect(plan.providerUsed).toBe('circadian-planner-local');
  });

  it('menolak slot AI yang menyentuh jendela wind-down', async () => {
    chatMock.mockResolvedValue(
      validAiResponse([
        { label: 'Slot 1: Belajar Mikro Sore (20 Mins)', start: '19:50', end: '20:10' },
      ])
    );

    const plan = await recommendCircadianPlan(schoolDayInput);

    expect(plan.providerUsed).toBe('circadian-planner-local');
  });

  it('prompt AI menyebut jam bangun dan batasan wind-down secara eksplisit', async () => {
    chatMock.mockResolvedValue(
      validAiResponse([
        { label: 'Slot 1: Belajar Mikro Pagi (20 Mins)', start: '15:00', end: '15:20' },
      ])
    );

    await recommendCircadianPlan(schoolDayInput);

    const prompt = String(chatMock.mock.calls[0]?.[0]?.messages[1]?.content ?? '');
    expect(prompt).toContain('Asumsi Bangun Tidur: 06:00 WIB');
    expect(prompt).toContain('Batasan keras');
    expect(prompt).toContain('20:00');
  });
});

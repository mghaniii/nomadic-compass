import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextResponse } from 'next/server';

const mockGetUser = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: {
      getUser: (...args: unknown[]) => mockGetUser(...args),
    },
  }),
}));

const mockChat = vi.fn();

vi.mock('@/lib/ai/gateway', () => ({
  AiGateway: vi.fn().mockImplementation(function () {
    return { chat: (...args: unknown[]) => mockChat(...args) };
  }),
}));

const mockCheckRateLimit = vi.fn();

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
  rateLimitResponse: (result: { reset: number; remaining: number; limit: number }) =>
    NextResponse.json(
      {
        error: 'Rate limit exceeded',
        retry_after_seconds: Math.max(1, Math.ceil((result.reset - Date.now()) / 1000)),
      },
      {
        status: 429,
        headers: { 'Retry-After': String(Math.max(1, Math.ceil((result.reset - Date.now()) / 1000))) },
      }
    ),
  RATE_LIMITS: { curriculumBreakdown: { limit: 6, windowMs: 60_000 } },
}));

const mockExtractWithTimeout = vi.fn();

vi.mock('@/lib/horizon/extract-document', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/horizon/extract-document')>();
  return {
    ...actual,
    // Akses mock ditunda ke closure agar lolos hoisting vitest; default impl
    // dipasang di beforeEach melalui vi.importActual.
    extractFileTextWithTimeout: (file: File) => mockExtractWithTimeout(file),
  };
});

import { POST } from './route';

const ENDPOINT = 'http://localhost/api/horizon/learning-paths/breakdown';

function jsonRequest(body: unknown): Request {
  return new Request(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function multipartRequest(fields: { title: string; mode?: string; file?: File }): Request {
  const formData = new FormData();
  formData.append('title', fields.title);
  if (fields.mode) formData.append('mode', fields.mode);
  if (fields.file) formData.append('file', fields.file);
  return new Request(ENDPOINT, { method: 'POST', body: formData });
}

function aiModulesData(topicTitle?: string): Record<string, unknown> {
  return {
    topicTitle: topicTitle ?? 'Analisis Data Spasial Mitigasi Bencana',
    topicSummary: 'Ringkasan kurikulum',
    estimatedTotalHours: 3,
    modules: [
      {
        moduleNumber: '01',
        moduleType: 'course',
        typeLabel: 'MODUL 01 • SINTESIS KONSEP',
        title: 'Modul Satu Spesifik',
        description: 'Deskripsi modul satu yang memadai.',
        status: 'active',
        statusLabel: 'Siap Dimulai',
        durationLabel: '45 Menit Refleksi',
        subtopics: ['Sub topik pertama', 'Sub topik kedua', 'Sub topik ketiga'],
        checklist: [{ id: 'chk-01-1', text: 'Langkah pertama', isCompleted: false }],
      },
      {
        moduleNumber: '02',
        moduleType: 'project',
        typeLabel: 'MODUL 02 • AKSI NYATA (NGLAKONI)',
        title: 'Proyek Aksi Nyata',
        description: 'Deskripsi modul dua yang memadai.',
        status: 'locked',
        statusLabel: 'Terkunci',
        durationLabel: '60 Menit Proyek',
        prerequisiteLabel: 'Prasyarat: Selesaikan Modul 01',
        waitingLabel: 'Menunggu Modul 01 selesai',
        checklist: [{ id: 'chk-2', text: 'Langkah proyek', isCompleted: false }],
      },
      {
        moduleNumber: '03',
        moduleType: 'review',
        typeLabel: 'MODUL 03 • RETENSI NALAR',
        title: 'Evaluasi Retensi Nalar',
        description: 'Deskripsi modul tiga yang memadai.',
        status: 'locked',
        statusLabel: 'Terkunci',
        durationLabel: '20 Menit Kuis',
        prerequisiteLabel: 'Prasyarat: Selesaikan Modul 02',
        waitingLabel: 'Menunggu verifikasi Aksi Nyata',
        checklist: [{ id: 'chk-03-1', text: 'Langkah evaluasi', isCompleted: false }],
      },
    ],
  };
}

function aiModulesJson(topicTitle?: string): string {
  return JSON.stringify(aiModulesData(topicTitle));
}

function authenticatedUser() {
  mockGetUser.mockResolvedValue({ data: { user: { id: 'test-user-id' } }, error: null });
}

async function run(request: Request) {
  const response = await POST(request);
  return { status: response.status, body: await response.json() };
}

describe('POST /api/horizon/learning-paths/breakdown', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    authenticatedUser();
    mockCheckRateLimit.mockReturnValue({
      success: true,
      remaining: 5,
      reset: Date.now() + 60_000,
      limit: 6,
    });
    const actualExtract = await vi.importActual<
      typeof import('@/lib/horizon/extract-document')
    >('@/lib/horizon/extract-document');
    mockExtractWithTimeout.mockImplementation((file: File) =>
      actualExtract.extractFileTextWithTimeout(file)
    );
  });

  it('menolak permintaan tanpa sesi (401)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: new Error('no session') });

    const { status, body } = await run(jsonRequest({ title: 'Belajar Rust', mode: 'socratic' }));

    expect(status).toBe(401);
    expect(body.success).toBe(false);
    expect(body.error).toBe('Unauthorized');
  });

  it('menolak topik terlalu singkat (400)', async () => {
    const { status, body } = await run(jsonRequest({ title: 'ab', mode: 'socratic' }));

    expect(status).toBe(400);
    expect(body.success).toBe(false);
  });

  it('mengembalikan 3 modul Tri-Nga dari output AI (JSON request)', async () => {
    mockChat.mockResolvedValue({
      content: aiModulesJson(),
      provider: 'groq',
      model: 'gpt-oss-120b',
      isGracefulFallback: false,
      latencyMs: 420,
    });

    const { status, body } = await run(jsonRequest({ title: 'Belajar Rust Memory Safety', mode: 'socratic' }));

    expect(status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.modules).toHaveLength(3);
    expect(body.modules.map((m: { moduleNumber: string }) => m.moduleNumber)).toEqual(['01', '02', '03']);
    expect(body.modules[0].status).toBe('active');
    expect(body.modules[1].status).toBe('locked');
    expect(body.modules[2].status).toBe('locked');
    expect(body.source).toBe('groq');
    expect(body.model).toBe('gpt-oss-120b');
    expect(body.topicTitle).toBe('Analisis Data Spasial Mitigasi Bencana');
  });

  it('menyertakan metadata modul AI yang sudah tersanitasi', async () => {
    const dataDenganMetadata = aiModulesData();
    const modul = dataDenganMetadata.modules as Array<Record<string, unknown>>;
    modul[0].durationLabel = '  45\u202E Menit\u0007 Refleksi  ';
    modul[1].prerequisiteLabel = 'P'.repeat(300);
    modul[1].waitingLabel = '   ';
    modul[2].prerequisiteLabel = 123;

    mockChat.mockResolvedValue({
      content: JSON.stringify(dataDenganMetadata),
      provider: 'groq',
      model: 'gpt-oss-120b',
      isGracefulFallback: false,
      latencyMs: 420,
    });

    const { status, body } = await run(jsonRequest({ title: 'Belajar Rust Memory Safety', mode: 'socratic' }));

    expect(status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.modules[0].durationLabel).toBe('45 Menit Refleksi');
    expect(body.modules[1].prerequisiteLabel).toBe('P'.repeat(200));
    expect(body.modules[1].waitingLabel).toBeUndefined();
    expect(body.modules[2].durationLabel).toBe('20 Menit Kuis');
    expect(body.modules[2].waitingLabel).toBe('Menunggu verifikasi Aksi Nyata');
    expect(body.modules[2].prerequisiteLabel).toBeUndefined();
  });

  it('mengosongkan topicTitle ketika AI tidak mengembalikan judul yang valid', async () => {
    const dataTanpaJudul = aiModulesData();
    delete dataTanpaJudul.topicTitle;
    mockChat.mockResolvedValue({
      content: JSON.stringify(dataTanpaJudul),
      provider: 'xkiro',
      model: 'qwen/qwen3.8-max:free',
      isGracefulFallback: false,
      latencyMs: 420,
    });

    const { status, body } = await run(jsonRequest({ title: 'doc1.pdf', mode: 'socratic' }));

    expect(status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.topicTitle).toBe('');
    expect(body.source).toBe('xkiro');
    expect(body.model).toBe('qwen/qwen3.8-max:free');
  });

  it('mengembalikan modul template saat AI graceful fallback', async () => {
    mockChat.mockResolvedValue({
      content: 'Maaf, sistem sedang mengalami kendala.',
      provider: 'cloudflare',
      model: 'graceful-fallback',
      isGracefulFallback: true,
      latencyMs: 0,
    });

    const { status, body } = await run(jsonRequest({ title: 'Filsafat Eksistensialisme', mode: 'lecture' }));

    expect(status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.source).toBe('fallback');
    expect(body.warning).toBeTruthy();
    expect(body.modules).toHaveLength(3);
  });

  it('menggunakan modul template saat output AI bukan JSON valid', async () => {
    mockChat.mockResolvedValue({
      content: 'Ini bukan JSON sama sekali.',
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      isGracefulFallback: false,
      latencyMs: 300,
    });

    const { status, body } = await run(jsonRequest({ title: 'Psikologi Kognitif', mode: 'socratic' }));

    expect(status).toBe(200);
    expect(body.source).toBe('fallback');
    expect(body.warning).toContain('Output AI tidak valid');
    expect(body.modules).toHaveLength(3);
    expect(mockChat).toHaveBeenCalledTimes(2);
  });

  it('retry dengan prompt ringkas saat output AI terpotong (finishReason length)', async () => {
    mockChat
      .mockResolvedValueOnce({
        content: '{"modules":[{"moduleNumber":"01","title":"Terpotong',
        provider: 'freellmapi',
        model: 'auto:fast',
        finishReason: 'length',
        isGracefulFallback: false,
        latencyMs: 19808,
      })
      .mockResolvedValueOnce({
        content: aiModulesJson(),
        provider: 'freellmapi',
        model: 'auto:fast',
        finishReason: 'stop',
        isGracefulFallback: false,
        latencyMs: 12000,
      });

    const { status, body } = await run(jsonRequest({ title: 'Belajar Rust', mode: 'socratic' }));

    expect(status).toBe(200);
    expect(body.source).toBe('freellmapi');
    expect(body.modules[0].title).toBe('Modul Satu Spesifik');
    expect(mockChat).toHaveBeenCalledTimes(2);
    const firstOptions = mockChat.mock.calls[0][0] as { maxTokens: number };
    expect(firstOptions.maxTokens).toBe(6000);
    const secondOptions = mockChat.mock.calls[1][0] as {
      maxTokens: number;
      messages: { role: string; content: string }[];
    };
    expect(secondOptions.maxTokens).toBe(6000);
    const retryPrompt = secondOptions.messages.find((m) => m.role === 'user')?.content ?? '';
    expect(retryPrompt).toContain('mode ringkas');
  });

  it('memberi warning jujur saat output AI tetap terpotong setelah retry', async () => {
    mockChat.mockResolvedValue({
      content: '{"modules":[{"moduleNumber":"01"',
      provider: 'freellmapi',
      model: 'auto:fast',
      finishReason: 'length',
      isGracefulFallback: false,
      latencyMs: 19000,
    });

    const { status, body } = await run(jsonRequest({ title: 'Belajar Rust', mode: 'socratic' }));

    expect(status).toBe(200);
    expect(body.source).toBe('fallback');
    expect(body.warning).toContain('terpotong');
    expect(body.modules).toHaveLength(3);
    expect(mockChat).toHaveBeenCalledTimes(2);
  });

  it('mengakomodasi mode lecture ke dalam prompt AI', async () => {
    mockChat.mockResolvedValue({
      content: aiModulesJson(),
      provider: 'groq',
      model: 'gpt-oss-120b',
      isGracefulFallback: false,
      latencyMs: 100,
    });

    await run(jsonRequest({ title: 'Sejarah Pemikiran Ekonomi', mode: 'lecture' }));

    expect(mockChat).toHaveBeenCalledTimes(1);
    const options = mockChat.mock.calls[0][0] as { messages: { role: string; content: string }[] };
    const userPrompt = options.messages.find((m) => m.role === 'user')?.content ?? '';
    expect(userPrompt).toContain('Direct Lecture');
    expect(userPrompt).not.toContain('metode Sokratis');
  });

  describe('unggahan berkas silabus (multipart)', () => {
    it('menyuntikkan isi berkas .txt ke prompt sebagai konten untrusted', async () => {
      mockChat.mockResolvedValue({
        content: aiModulesJson(),
        provider: 'groq',
        model: 'gpt-oss-120b',
        isGracefulFallback: false,
        latencyMs: 250,
      });
      const syllabus = 'Pertemuan 1: Pengantar Bahasa Rust\nPertemuan 2: Ownership dan Borrowing\nPertemuan 3: Lifetime';
      const file = new File([syllabus], 'silabus-rust.txt', { type: 'text/plain' });

      const { status, body } = await run(multipartRequest({ title: 'Rust dari nol', mode: 'socratic', file }));

      expect(status).toBe(200);
      expect(body.success).toBe(true);
      expect(body.modules).toHaveLength(3);

      const options = mockChat.mock.calls[0][0] as { messages: { role: string; content: string }[] };
      const userPrompt = options.messages.find((m) => m.role === 'user')?.content ?? '';
      expect(userPrompt).toContain('<untrusted_document_content>');
      expect(userPrompt).toContain('Ownership dan Borrowing');
      expect(userPrompt).toContain('Rust dari nol');
    });

    it('menyetujui permintaan multipart tanpa berkas (topik bebas)', async () => {
      mockChat.mockResolvedValue({
        content: aiModulesJson(),
        provider: 'groq',
        model: 'gpt-oss-120b',
        isGracefulFallback: false,
        latencyMs: 250,
      });

      const { status, body } = await run(multipartRequest({ title: 'Sosiologi Urban', mode: 'socratic' }));

      expect(status).toBe(200);
      expect(body.success).toBe(true);
      const options = mockChat.mock.calls[0][0] as { messages: { role: string; content: string }[] };
      const userPrompt = options.messages.find((m) => m.role === 'user')?.content ?? '';
      expect(userPrompt).not.toContain('<untrusted_document_content>');
    });

    it('menolak ekstensi yang tidak didukung (400)', async () => {
      const file = new File(['bin-body'], 'script.exe', { type: 'application/octet-stream' });

      const { status, body } = await run(multipartRequest({ title: 'Topik valid', mode: 'socratic', file }));

      expect(status).toBe(400);
      expect(body.success).toBe(false);
      expect(body.error).toContain('tidak didukung');
      expect(mockChat).not.toHaveBeenCalled();
    });

    it('menolak berkas melebihi 4 MB (400)', async () => {
      const oversize = new Uint8Array(4 * 1024 * 1024 + 1);
      const file = new File([oversize], 'silabus-besar.pdf', { type: 'application/pdf' });

      const { status, body } = await run(multipartRequest({ title: 'Topik valid', mode: 'socratic', file }));

      expect(status).toBe(400);
      expect(body.success).toBe(false);
      expect(body.error).toContain('4 MB');
      expect(mockChat).not.toHaveBeenCalled();
    });

    it('menolak PDF yang tidak menghasilkan teks terbaca (400)', async () => {
      const file = new File(['%PDF-1.4 broken not a real pdf'], 'silabus-corrupt.pdf', {
        type: 'application/pdf',
      });

      const { status, body } = await run(multipartRequest({ title: 'Topik valid', mode: 'socratic', file }));

      expect(status).toBe(400);
      expect(body.success).toBe(false);
      expect(body.error).toContain('teks yang dapat dibaca');
      expect(mockChat).not.toHaveBeenCalled();
    });

    it('menandai syllabusTruncated bila teks melebihi 25.000 karakter', async () => {
      mockChat.mockResolvedValue({
        content: aiModulesJson(),
        provider: 'groq',
        model: 'gpt-oss-120b',
        isGracefulFallback: false,
        latencyMs: 250,
      });
      const largeText = 'Materi.ptr '.repeat(3_000);
      const file = new File([largeText], 'silabus-panjang.txt', { type: 'text/plain' });

      const { status, body } = await run(multipartRequest({ title: 'Topik panjang', mode: 'socratic', file }));

      expect(status).toBe(200);
      expect(body.success).toBe(true);
      expect(body.syllabusTruncated).toBe(true);
      const options = mockChat.mock.calls[0][0] as { messages: { role: string; content: string }[] };
      const userPrompt = options.messages.find((m) => m.role === 'user')?.content ?? '';
      expect(userPrompt).toContain('<untrusted_document_content>');
      // Prompt dibatasi: teks yang masuk tidak melebihi 25.000 karakter utuh.
      // lastIndexOf dipakai karena tag juga disebut di baris peringatan.
      const block = userPrompt.slice(
        userPrompt.lastIndexOf('<untrusted_document_content>') + '<untrusted_document_content>'.length,
        userPrompt.indexOf('</untrusted_document_content>')
      );
      expect(block.trim().length).toBeLessThanOrEqual(25_000);
    });

    it('menolak ekstraksi yang memakan waktu terlalu lama (400)', async () => {
      mockExtractWithTimeout.mockRejectedValue(
        new Error('Ekstraksi teks dari berkas memakan waktu terlalu lama. Coba unggah berkas yang lebih kecil.')
      );
      const file = new File(['teks'], 'silabus-lambat.txt', { type: 'text/plain' });

      const { status, body } = await run(multipartRequest({ title: 'Topik valid', mode: 'socratic', file }));

      expect(status).toBe(400);
      expect(body.success).toBe(false);
      expect(body.error).toContain('memakan waktu terlalu lama');
      expect(mockChat).not.toHaveBeenCalled();
    });
  });

  it('menolak permintaan saat rate limit terlampaui (429)', async () => {
    mockCheckRateLimit.mockReturnValue({
      success: false,
      remaining: 0,
      reset: Date.now() + 30_000,
      limit: 6,
    });

    const { status, body } = await run(jsonRequest({ title: 'Belajar Rust', mode: 'socratic' }));

    expect(status).toBe(429);
    expect(body.error).toBe('Rate limit exceeded');
    expect(body.retry_after_seconds).toBeGreaterThan(0);
    expect(mockChat).not.toHaveBeenCalled();
  });

  it('membersihkan karakter kontrol berbahaya dari output AI', async () => {
    const poisoned = aiModulesData();
    (poisoned.modules as Array<Record<string, unknown>>)[0].title = 'Konsep \u202EDasar Rust';
    ((poisoned.modules as Array<Record<string, unknown>>)[0].subtopics as string[])[0] = 'Ownership\u200B dan Borrowing';
    ((poisoned.modules as Array<Record<string, unknown>>)[0].checklist as Array<Record<string, unknown>>)[0].text =
      'Pelajari\u0007dasar';
    poisoned.topicTitle = 'Pemrograman\u0000Rust';

    mockChat.mockResolvedValue({
      content: JSON.stringify(poisoned),
      provider: 'groq',
      model: 'gpt-oss-120b',
      isGracefulFallback: false,
      latencyMs: 250,
    });

    const { status, body } = await run(jsonRequest({ title: 'Rust memory safety', mode: 'socratic' }));

    expect(status).toBe(200);
    expect(body.modules[0].title).toBe('Konsep Dasar Rust');
    expect(body.modules[0].subtopics[0]).toBe('Ownership dan Borrowing');
    expect(body.modules[0].checklist[0].text).not.toContain('\u0007');
    expect(body.topicTitle).toBe('PemrogramanRust');
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockInsert = vi.fn();
const mockSelect = vi.fn();
const mockEq = vi.fn();
const mockSingle = vi.fn();
const mockMaybeSingle = vi.fn();
const mockOrder = vi.fn();
const mockLimit = vi.fn();

const mockDelete = vi.fn().mockReturnValue({
  eq: vi.fn().mockReturnValue({
    eq: vi.fn().mockResolvedValue({ error: null }),
  }),
});

const mockFrom = vi.fn((table: string) => {
  if (table === 'knowledge_sources') {
    return {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: mockMaybeSingle,
          }),
          order: vi.fn().mockReturnValue({
            limit: mockLimit,
          }),
        }),
      }),
      insert: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: mockSingle,
        }),
      }),
      delete: mockDelete,
    };
  }
  if (table === 'knowledge_chunks') {
    return {
      insert: mockInsert,
      delete: mockDelete,
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ count: 4 }),
      }),
    };
  }
  return {};
});

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'test-user-id' } } }),
    },
    from: (t: string) => mockFrom(t),
  }),
}));

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: vi.fn().mockReturnValue({
    from: (t: string) => mockFrom(t),
  }),
}));

vi.mock('@/lib/horizon/service', () => ({
  getOrCreateLearnerId: vi.fn().mockResolvedValue('learner-test-uuid'),
}));

vi.mock('@/lib/ai/azure-embedding', () => ({
  isAzureEmbeddingConfigured: vi.fn().mockReturnValue(true),
  generateBatchEmbeddings: vi.fn().mockResolvedValue([
    new Array(1536).fill(0.1),
    new Array(1536).fill(0.2),
  ]),
}));

vi.mock('@/lib/ai/gateway', () => ({
  aiGateway: {
    chat: vi.fn().mockResolvedValue({
      content: '### Pertemuan 1: Pengantar Statistika\n- Materi: Sampel dan Populasi',
      provider: 'xkiro',
    }),
  },
}));

import zlib from 'zlib';
import {
  chunkDocumentText,
  extractPdfTextFallback,
  synthesizeDocumentTable,
  extractFirstPdfImage,
  ocrPdfImageWithVision,
  GET,
  POST,
  DELETE,
} from './route';

describe('Document Ingestion Engine (/api/horizon/ingest)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('chunkDocumentText', () => {
    it('returns empty array for empty or whitespace text', () => {
      expect(chunkDocumentText('')).toEqual([]);
      expect(chunkDocumentText('   \n\n  ')).toEqual([]);
    });

    it('splits text by double newlines into semantic chunks', () => {
      const text = 'Paragraf pertama tentang Docker.\n\nParagraf kedua tentang Compose.\n\nParagraf ketiga tentang Swarm.';
      const chunks = chunkDocumentText(text, 1000, 50, 10);
      expect(chunks.length).toBeGreaterThanOrEqual(1);
    });

    it('slices oversized paragraphs according to maxChunkChars', () => {
      const longText = 'A'.repeat(3000);
      const chunks = chunkDocumentText(longText, 1000, 100, 10);
      expect(chunks.length).toBeGreaterThanOrEqual(3);
    });
  });

  describe('extractPdfTextFallback', () => {
    it('decompresses FlateDecode PDF stream and extracts clean human text', () => {
      const streamContent = 'BT /F1 12 Tf (Rencana Pembelajaran Semester) Tj 20 0 Td [(Mata Kuliah) 12 (Statistika Terapan)] TJ ET';
      const deflated = zlib.deflateSync(Buffer.from(streamContent));
      const fakePdf = Buffer.concat([
        Buffer.from('%PDF-1.4\n1 0 obj\n<< /Length ' + deflated.length + ' /Filter /FlateDecode >>\nstream\r\n'),
        deflated,
        Buffer.from('\r\nendstream\nendobj\n%%EOF'),
      ]);

      const extracted = extractPdfTextFallback(fakePdf);
      expect(extracted).toContain('Rencana Pembelajaran Semester');
      expect(extracted).toContain('Mata Kuliah');
      expect(extracted).toContain('Statistika Terapan');
      // Must not contain compressed binary noise
      expect(extracted).not.toContain('^');
      expect(extracted).not.toContain('~');
    });

    it('correctly joins single-character kerning arrays into full words instead of spaced letters', () => {
      // PDF kerning array with individual characters: [(s) 10 (o) -5 (a) 12 (l) -250 (m) 8 (e) 4 (d) 2 (i) (a)] TJ
      const streamContent = 'BT /F1 10 Tf [(s) 10 (o) -5 (a) 12 (l) -250 (m) 8 (e) 4 (d) 2 (i) (a)] TJ ET';
      const deflated = zlib.deflateSync(Buffer.from(streamContent));
      const fakePdf = Buffer.concat([
        Buffer.from('%PDF-1.4\n1 0 obj\n<< /Length ' + deflated.length + ' /Filter /FlateDecode >>\nstream\r\n'),
        deflated,
        Buffer.from('\r\nendstream\nendobj\n%%EOF'),
      ]);

      const extracted = extractPdfTextFallback(fakePdf);
      expect(extracted).toBe('soal media');
      expect(extracted).not.toContain('s o a l');
    });

    it('returns empty string gracefully for corrupt or non-PDF buffers', () => {
      const corrupt = Buffer.from('Corrupt non-pdf random bytes \x00\x01\x02\x03');
      expect(extractPdfTextFallback(corrupt)).toBe('');
    });
  });

  describe('synthesizeDocumentTable', () => {
    it('returns raw text if text length is shorter than 80 characters', async () => {
      const shortText = 'Dokumen pendek';
      const result = await synthesizeDocumentTable(shortText, 'RPS Singkat');
      expect(result).toBe(shortText);
    });

    it('synthesizes tabular syllabus text into structured markdown using AI Gateway', async () => {
      const mockGateway = {
        chat: vi.fn().mockResolvedValue({
          content: '### Pertemuan 1: Pengantar Statistika\n- Materi: Sampel dan Populasi',
          provider: 'xkiro',
        }),
      };
      const rawMatrix = 'Minggu 1 RPS Statistika Sampel dan Populasi Tugas 1 Ujian Tengah Semester Metode Ceramah Diskusi Bahan Kajian Probabilitas'.repeat(2);
      const result = await synthesizeDocumentTable(rawMatrix, 'RPS Statistika.pdf', mockGateway as any);
      expect(result).toContain('### Pertemuan 1: Pengantar Statistika');
      expect(result).toContain('Materi: Sampel dan Populasi');
      expect(mockGateway.chat).toHaveBeenCalledTimes(1);
    });

    it('falls back to raw text if AI Gateway throws an error', async () => {
      const mockFailingGateway = {
        chat: vi.fn().mockRejectedValueOnce(new Error('Gateway timeout')),
      };
      const rawText = 'Teks dokumen yang cukup panjang untuk diproses tapi gateway sedang offline dan mengalami kegagalan koneksi.'.repeat(2);
      const result = await synthesizeDocumentTable(rawText, 'Dokumen Uji', mockFailingGateway as any);
      expect(result).toBe(rawText);
    });
  });

  describe('extractFirstPdfImage', () => {
    it('returns null for empty or too short buffers', () => {
      expect(extractFirstPdfImage(Buffer.from(''))).toBeNull();
      expect(extractFirstPdfImage(Buffer.from('short'))).toBeNull();
    });

    it('extracts embedded JPEG image stream with /DCTDecode', () => {
      const fakeJpegData = Buffer.concat([
        Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
        Buffer.alloc(600, 0x55),
        Buffer.from([0xff, 0xd9]),
      ]);

      const fakePdf = Buffer.concat([
        Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /XObject /Subtype /Image /Filter /DCTDecode >>\nstream\r\n'),
        fakeJpegData,
        Buffer.from('\r\nendstream\nendobj\n%%EOF'),
      ]);

      const extracted = extractFirstPdfImage(fakePdf);
      expect(extracted).not.toBeNull();
      expect(extracted?.mimeType).toBe('image/jpeg');
      expect(extracted?.buffer.length).toBeGreaterThanOrEqual(600);
    });
  });

  describe('ocrPdfImageWithVision', () => {
    it('returns empty string if buffer is too short', async () => {
      const shortBuf = Buffer.from('abc');
      const res = await ocrPdfImageWithVision(shortBuf, 'image/jpeg', 'Test');
      expect(res).toBe('');
    });

    it('transcribes visual schedule image using vision model capability', async () => {
      const fakeImage = Buffer.alloc(800, 0xaa);
      const mockGateway = {
        chat: vi.fn().mockResolvedValue({
          content: '| Hari | Jam | Mata Kuliah | Kelas | Ruang |\n| Senin | 08:00 | Statistika | TIF RP 24 B | R.301 |',
          provider: 'xkiro',
        }),
      };

      const res = await ocrPdfImageWithVision(fakeImage, 'image/jpeg', 'Jadwal Kuliah TIF RP 24 B', mockGateway as any);
      expect(res).toContain('TIF RP 24 B');
      expect(res).toContain('Statistika');
      expect(mockGateway.chat).toHaveBeenCalledWith(
        expect.objectContaining({
          requiredCapability: 'vision',
        })
      );
    });
  });

  describe('GET /api/horizon/ingest', () => {
    it('returns empty array if no sources found or db error', async () => {
      mockLimit.mockResolvedValueOnce({ data: [], error: null });
      const res = await GET();
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.sources).toEqual([]);
    });
  });

  describe('POST /api/horizon/ingest', () => {
    it('rejects short or empty content with 400', async () => {
      const req = new Request('https://app.test/api/horizon/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'Pendek' }),
      });

      const res = await POST(req);
      const json = await res.json();
      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
      expect(json.error).toContain('terlalu pendek');
    });

    it('successfully processes and embeds JSON content into knowledge_chunks', async () => {
      mockMaybeSingle.mockResolvedValueOnce({ data: null }); // Not existing
      mockSingle.mockResolvedValueOnce({
        data: {
          id: 'source-123',
          title: 'Belajar FastAPI',
          source_type: 'note',
          created_at: new Date().toISOString(),
        },
        error: null,
      });
      mockInsert.mockResolvedValueOnce({ error: null });

      const req = new Request('https://app.test/api/horizon/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Belajar FastAPI',
          content: 'FastAPI adalah framework modern berkinerja tinggi untuk membangun API dengan Python.\n\nMemiliki dukungan asinkronus dan validasi otomatis dengan Pydantic.',
        }),
      });

      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.source.title).toBe('Belajar FastAPI');
      expect(json.source.isEmbedded).toBe(true);
    });
  });

  describe('DELETE /api/horizon/ingest', () => {
    it('rejects request without document id with 400', async () => {
      const req = new Request('https://app.test/api/horizon/ingest', {
        method: 'DELETE',
      });

      const res = await DELETE(req);
      const json = await res.json();
      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
      expect(json.error).toContain('ID dokumen');
    });

    it('successfully deletes document and associated chunks with 200', async () => {
      const req = new Request('https://app.test/api/horizon/ingest?id=source-123', {
        method: 'DELETE',
      });

      const res = await DELETE(req);
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.message).toContain('berhasil dihapus');
    });
  });
});

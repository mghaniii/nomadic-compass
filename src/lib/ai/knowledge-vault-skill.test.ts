import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  detectKnowledgeVaultSearchIntent,
  continueSocraticDialogue,
} from './socratic-evaluator';

const mockSearchInternalRag = vi.fn();
const mockChat = vi.fn();

vi.mock('./hybrid-search', () => ({
  hybridSearchEngine: {
    searchInternalRag: (...args: unknown[]) => mockSearchInternalRag(...args),
  },
}));

vi.mock('./gateway', () => ({
  aiGateway: {
    chat: (...args: unknown[]) => mockChat(...args),
  },
}));

describe('Knowledge Vault Skill & Search Intent (nomadic_knowledge_vault)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('detectKnowledgeVaultSearchIntent', () => {
    it('detects explicit document search requests accurately', () => {
      expect(
        detectKnowledgeVaultSearchIntent(
          'Hermes, tolong carikan materi tentang Webhook dari PDF yang pernah saya upload'
        )
      ).toBe(true);

      expect(
        detectKnowledgeVaultSearchIntent('Bisa tolong carikan materi arsitektur microservices?')
      ).toBe(true);

      expect(
        detectKnowledgeVaultSearchIntent('Apa yang tertulis di catatan yang saya upload?')
      ).toBe(true);

      expect(
        detectKnowledgeVaultSearchIntent('Coba cek materi di knowledge vault saya')
      ).toBe(true);

      expect(
        detectKnowledgeVaultSearchIntent('apa saja topik bahasan di PDF RPS Statistika saya')
      ).toBe(true);

      expect(
        detectKnowledgeVaultSearchIntent('Bahas materi "RPS statistika.pdf":\n"Berikut cuplikannya"')
      ).toBe(true);
    });

    it('returns false for standard conceptual answers without document search intent', () => {
      expect(
        detectKnowledgeVaultSearchIntent(
          'Closure adalah fungsi yang mengingat variabel di lexical scope-nya.'
        )
      ).toBe(false);

      expect(
        detectKnowledgeVaultSearchIntent('Saya sudah paham alur event loop dan call stack.')
      ).toBe(false);
    });
  });

  describe('continueSocraticDialogue with Knowledge Vault RAG Context', () => {
    it('searches internal RAG and injects retrieved context when intent is detected', async () => {
      mockSearchInternalRag.mockResolvedValueOnce([
        {
          id: 'chunk-1',
          title: 'Panduan_Webhook_Security.pdf',
          content: 'X-Hub-Signature-256 menggunakan kunci HMAC SHA-256 untuk memvalidasi payload.',
          score: 0.91,
          source: 'internal_rag',
        },
      ]);

      mockChat.mockResolvedValueOnce({
        content: JSON.stringify({
          feedback: 'Berdasarkan dokumen Panduan_Webhook_Security.pdf yang Anda unggah, X-Hub-Signature menggunakan HMAC SHA-256.',
          newlyCoveredSubtopics: ['Error handling (try/catch/finally, Error object)'],
          isCompleted: false,
          hermesReply: 'Berdasarkan dokumen Panduan_Webhook_Security.pdf yang pernah Anda unggah, verifikasi signature dilakukan dengan membandingkan hash HMAC SHA-256 dari body pesan mentah. Menurut Anda, mengapa validasi ini krusial sebelum memproses webhook?',
          sentiment: {
            state: 'Tenang',
            calm_score: 85,
            cognitive_friction_detected: false,
          },
        }),
        provider: 'cloudflare',
        model: 'llama-3.3-70b',
        latencyMs: 320,
      });

      const mockSupabase = {} as any;
      const result = await continueSocraticDialogue({
        topicTitle: 'JavaScript Dasar',
        history: [],
        latestAnswer: 'Hermes, tolong carikan materi tentang Webhook dari PDF yang pernah saya upload',
        turnCount: 1,
        persona: 'sokratis',
        learnerId: 'learner-test-uuid',
        supabaseClient: mockSupabase,
      });

      expect(mockSearchInternalRag).toHaveBeenCalledTimes(1);
      expect(mockChat).toHaveBeenCalledTimes(1);

      // Verify prompt passed to AI contains the injected Knowledge Vault context block
      const chatCall = mockChat.mock.calls[0][0];
      const systemMessage = chatCall.messages.find((m: { role: string }) => m.role === 'system');

      expect(systemMessage.content).toContain('REFERENSI REPOSITORI TERHUBUNG (BRAIN KNOWLEDGE VAULT PEMBELAJAR)');
      expect(systemMessage.content).toContain('Panduan_Webhook_Security.pdf');
      expect(systemMessage.content).toContain('nomadic_knowledge_vault');

      expect(result.hermesReply).toContain('Panduan_Webhook_Security.pdf');
    });
  });
});

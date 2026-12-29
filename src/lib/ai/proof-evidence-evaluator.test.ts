import { describe, expect, it, vi } from 'vitest';
import type { AiGateway } from './gateway';
import { evaluateImageEvidence, evaluateTextEvidence } from './proof-evidence-evaluator';

const context = {
  missionTitle: 'Membangun API',
  missionDescription: 'Bangun API CRUD dengan bukti kode.',
  topicTitle: 'Backend',
};

function gatewayWith(content: unknown, extra: Record<string, unknown> = {}) {
  const chat = vi.fn().mockResolvedValue({
    content: typeof content === 'string' ? content : JSON.stringify(content),
    provider: 'xkiro',
    ...extra,
  });
  return { gateway: { chat } as unknown as AiGateway, chat };
}

function rubric(overrides: Record<string, unknown> = {}) {
  return {
    relevance: 0.9,
    confidence: 0.85,
    detected_elements: ['endpoint', 'kode'],
    missing_requirements: [],
    observations: 'Bukti relevan.',
    ocr_text: 'kode proyek',
    ...overrides,
  };
}

describe('proof evidence evaluator (fail-closed)', () => {
  it('verifies only when scores reach thresholds and no requirement is missing', async () => {
    const { gateway } = gatewayWith(rubric());
    const result = await evaluateImageEvidence(
      { ...context, imageBase64: 'aGVsbG8=', mimeType: 'image/png' },
      gateway
    );
    expect(result.status).toBe('verified');
    expect(result.rubric).toMatchObject({ relevance: 0.9, confidence: 0.85, missing_requirements: [] });
  });

  it('rejects valid rubrics below thresholds or with missing requirements', async () => {
    const low = gatewayWith(rubric({ relevance: 0.5 }));
    expect((await evaluateImageEvidence({ ...context, imageBase64: 'aGVsbG8=', mimeType: 'image/png' }, low.gateway)).status).toBe('rejected');

    const missing = gatewayWith(rubric({ missing_requirements: ['Tidak ada bukti deploy'] }));
    expect((await evaluateImageEvidence({ ...context, imageBase64: 'aGVsbG8=', mimeType: 'image/png' }, missing.gateway)).status).toBe('rejected');
  });

  it('returns inconclusive for malformed rubrics instead of trusting partial JSON', async () => {
    const malformed = [
      rubric({ missing_requirements: 'tidak ada' }),
      rubric({ missing_requirements: [123] }),
      rubric({ relevance: 1.5 }),
      rubric({ confidence: -0.1 }),
      rubric({ relevance: '0.95' }),
      'bukan json',
    ];
    for (const payload of malformed) {
      const { gateway } = gatewayWith(payload);
      const result = await evaluateImageEvidence(
        { ...context, imageBase64: 'aGVsbG8=', mimeType: 'image/png' },
        gateway
      );
      expect(result.status, JSON.stringify(payload)).toBe('inconclusive');
    }
  });

  it('returns inconclusive on provider failure, fallback, or quota exhaustion', async () => {
    const failing = { chat: vi.fn().mockRejectedValue(new Error('network down')) } as unknown as AiGateway;
    expect((await evaluateImageEvidence({ ...context, imageBase64: 'aGVsbG8=', mimeType: 'image/png' }, failing)).status).toBe('inconclusive');

    const fallback = gatewayWith(rubric(), { isGracefulFallback: true });
    expect((await evaluateImageEvidence({ ...context, imageBase64: 'aGVsbG8=', mimeType: 'image/png' }, fallback.gateway)).status).toBe('inconclusive');

    const quota = gatewayWith(rubric(), { isQuotaExceeded: true });
    expect((await evaluateImageEvidence({ ...context, imageBase64: 'aGVsbG8=', mimeType: 'image/png' }, quota.gateway)).status).toBe('inconclusive');
  });

  it('does not call the provider when extracted PDF/link text is too short', async () => {
    const { gateway, chat } = gatewayWith(rubric());
    const result = await evaluateTextEvidence(
      { ...context, sourceLabel: 'Tautan Proyek', sourceText: 'terlalu pendek' },
      gateway
    );
    expect(result.status).toBe('inconclusive');
    expect(result.provider).toBe('extractor');
    expect(chat).not.toHaveBeenCalled();
  });
});

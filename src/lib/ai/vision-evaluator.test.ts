import { describe, it, expect, vi } from 'vitest';
import { evaluateProofWithVision, evaluateProofAnswer } from './vision-evaluator';
import { AiGateway } from './gateway';

describe('Vision Evaluator (Qwen3-VL & Multimodal)', () => {
  it('successfully extracts OCR, scores rubric, and generates Socratic question', async () => {
    const mockChat = vi.fn().mockResolvedValue({
      content: JSON.stringify({
        ocr_text: 'const express = require("express"); app.listen(3000);',
        visual_relevance: 0.94,
        confidence: 0.92,
        detected_elements: ['code', 'node_server', 'port_3000'],
        missing_requirements: [],
        observations: 'Skrip Node.js terdeteksi menginisialisasi server pada port 3000.',
        question: 'Mengapa Anda memilih port 3000 dan bagaimana arsitektur error handler pada endpoint tersebut?',
        is_acceptable: true,
      }),
      provider: 'xkiro',
      model: 'qwen/qwen3-vl-plus:free',
    });

    const mockGateway = {
      chat: mockChat,
    } as unknown as AiGateway;

    const result = await evaluateProofWithVision(
      {
        imageBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        mimeType: 'image/png',
        missionTitle: 'Membangun API Backend',
        missionDescription: 'Implementasi server API',
        topicTitle: 'Arsitektur Backend',
      },
      mockGateway
    );

    expect(result.ocr_text).toContain('const express');
    expect(result.visual_relevance).toBe(0.94);
    expect(result.is_acceptable).toBe(true);
    expect(result.question).toContain('port 3000');
    expect(result.provider).toBe('xkiro');
    expect(mockChat).toHaveBeenCalledWith(
      expect.objectContaining({
        requiredCapability: 'vision',
        preferredProvider: 'xkiro',
      })
    );
  });

  it('evaluates learner Socratic answer correctly', async () => {
    const mockChat = vi.fn().mockResolvedValue({
      content: JSON.stringify({
        score: 0.88,
        confidence: 0.90,
        critical_misconception: false,
        feedback: 'Penjelasan pemilihan arsitektur dan penanganan port sangat tepat.',
        is_verified: true,
      }),
      provider: 'xkiro',
      model: 'qwen/qwen3-vl-plus:free',
    });

    const mockGateway = {
      chat: mockChat,
    } as unknown as AiGateway;

    const result = await evaluateProofAnswer(
      {
        question: 'Mengapa Anda memilih port 3000?',
        answer: 'Karena port 3000 adalah konvensi dev server lokal yang tidak bentrok dengan default port 80/443.',
        missionTitle: 'Membangun API Backend',
        ocrText: 'const express = require("express"); app.listen(3000);',
        observations: 'Server nodejs berjalan.',
      },
      mockGateway
    );

    expect(result.score).toBe(0.88);
    expect(result.is_verified).toBe(true);
    expect(result.critical_misconception).toBe(false);
    expect(result.provider).toBe('xkiro');
  });

  it('gracefully degrades when AI chat throws error', async () => {
    const mockChat = vi.fn().mockRejectedValue(new Error('Network timeout'));

    const mockGateway = {
      chat: mockChat,
    } as unknown as AiGateway;

    const result = await evaluateProofWithVision(
      {
        imageUrl: 'https://example.com/test.png',
        missionTitle: 'Membangun API Backend',
      },
      mockGateway
    );

    expect(result.is_acceptable).toBe(true);
    expect(result.provider).toBe('fallback');
    expect(result.question).toContain('Membangun API Backend');
  });
});

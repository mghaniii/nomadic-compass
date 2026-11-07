import { describe, expect, it } from 'vitest';
import {
  capDialogueHistory,
  isDialogueHistoryOverflow,
  MAX_DIALOGUE_TURNS,
  type DialogueTurnLike,
} from './dialogue-history';

function turn(role: 'hermes' | 'learner', text: string, channel?: 'web' | 'whatsapp'): DialogueTurnLike {
  return { role, text, channel, timestamp: '2026-09-20T00:00:00.000Z' };
}

function historyOf(length: number): DialogueTurnLike[] {
  return Array.from({ length }, (_, i) => turn(i % 2 === 0 ? 'hermes' : 'learner', `turn-${i}`));
}

describe('MAX_DIALOGUE_TURNS', () => {
  it('selaras dengan guard RPC 029 (array > 24 ditolak)', () => {
    expect(MAX_DIALOGUE_TURNS).toBe(24);
  });
});

describe('capDialogueHistory', () => {
  it('mengembalikan array apa adanya bila sudah muat', () => {
    const history = historyOf(MAX_DIALOGUE_TURNS);
    const capped = capDialogueHistory(history);

    expect(capped).toHaveLength(MAX_DIALOGUE_TURNS);
    expect(capped[0]).toBe(history[0]);
    expect(capped[capped.length - 1]).toBe(history[history.length - 1]);
  });

  it('memangkas ke tepat 24 entri saat overflow (kasus giliran ke-12)', () => {
    const history = historyOf(25);
    const capped = capDialogueHistory(history);

    expect(capped).toHaveLength(MAX_DIALOGUE_TURNS);
    // Guard RPC menolak panjang > 24, jadi hasil harus <= 24.
    expect(capped.length).toBeLessThanOrEqual(MAX_DIALOGUE_TURNS);
  });

  it('mempertahankan giliran pembuka (seed) sebagai entri pertama', () => {
    const history = historyOf(40);
    const capped = capDialogueHistory(history);

    expect(capped).toHaveLength(MAX_DIALOGUE_TURNS);
    expect(capped[0]).toBe(history[0]);
  });

  it('mempertahankan giliran terbaru setelah seed', () => {
    const history = historyOf(30);
    const capped = capDialogueHistory(history);

    // 1 seed + 23 terbaru → entri terakhir tetap yang paling baru.
    expect(capped[capped.length - 1]).toBe(history[29]);
    expect(capped[1]).toBe(history[7]);
  });

  it('tidak memutasi array masukan', () => {
    const history = historyOf(30);
    const snapshot = [...history];

    capDialogueHistory(history);

    expect(history).toEqual(snapshot);
    expect(history).toHaveLength(30);
  });

  it('menangani max=1 dan max<=0 serta array kosong', () => {
    expect(capDialogueHistory(historyOf(10), 1)).toHaveLength(1);
    expect(capDialogueHistory(historyOf(10), 0)).toEqual([]);
    expect(capDialogueHistory([], 24)).toEqual([]);
  });
});

describe('isDialogueHistoryOverflow', () => {
  it('false pada batas, true saat melewati', () => {
    expect(isDialogueHistoryOverflow(historyOf(MAX_DIALOGUE_TURNS))).toBe(false);
    expect(isDialogueHistoryOverflow(historyOf(MAX_DIALOGUE_TURNS + 1))).toBe(true);
  });
});
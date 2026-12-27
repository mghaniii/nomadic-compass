import { describe, it, expect } from 'vitest';
import {
  capDialogueHistory,
  isDialogueHistoryOverflow,
  isNonLearningDialogueTurn,
  isSoftDialogueTurn,
  MAX_DIALOGUE_TURNS,
  type DialogueTurnLike,
} from './dialogue-history';

const turn = (
  role: 'hermes' | 'learner',
  extra: Partial<DialogueTurnLike> = {}
): DialogueTurnLike => ({ role, text: `teks-${role}`, ...extra });

describe('isSoftDialogueTurn', () => {
  it('mengenali giliran yang ditandai soft_mode', () => {
    expect(isSoftDialogueTurn(turn('learner', { soft_mode: true }))).toBe(true);
    expect(isSoftDialogueTurn(turn('hermes', { soft_mode: true }))).toBe(true);
  });

  it('tidak menganggap giliran biasa sebagai soft-mode', () => {
    expect(isSoftDialogueTurn(turn('learner'))).toBe(false);
    expect(isSoftDialogueTurn(turn('hermes', { soft_mode: false }))).toBe(false);
  });

  it('menganggap turn tool non_scoring sebagai non-belajar', () => {
    expect(
      isNonLearningDialogueTurn(
        turn('learner', { non_scoring: true, turn_kind: 'tool_action' })
      )
    ).toBe(true);
    expect(isNonLearningDialogueTurn(turn('learner', { soft_mode: true }))).toBe(true);
    expect(isNonLearningDialogueTurn(turn('learner'))).toBe(false);
    expect(isNonLearningDialogueTurn(null)).toBe(false);
  });

  it('tahan terhadap masukan kosong/aneh', () => {
    expect(isSoftDialogueTurn(null as unknown as DialogueTurnLike)).toBe(false);
    expect(isSoftDialogueTurn(undefined as unknown as DialogueTurnLike)).toBe(
      false
    );
  });
});

describe('capDialogueHistory bersama giliran soft-mode', () => {
  it('mempertahankan batas 24 entri meski ada item soft_mode', () => {
    const history: DialogueTurnLike[] = [
      turn('hermes', { text: 'seed' }),
      ...Array.from({ length: 10 }, () => turn('learner', { soft_mode: true })),
      ...Array.from({ length: 20 }, (_, i) => turn(i % 2 ? 'learner' : 'hermes')),
    ];
    const capped = capDialogueHistory(history);
    expect(capped.length).toBeLessThanOrEqual(MAX_DIALOGUE_TURNS);
    expect(capped[0]).toMatchObject({ text: 'seed' });
  });

  it('giliran soft tidak pernah dihapus secara khusus — mereka adalah bagian riwayat', () => {
    const history: DialogueTurnLike[] = [
      turn('hermes', { text: 'seed' }),
      turn('learner', { text: 'biasa' }),
      turn('learner', { text: 'tidur', soft_mode: true }),
      turn('hermes', { text: 'selamat tidur', soft_mode: true }),
    ];
    const capped = capDialogueHistory(history);
    expect(capped.map((h) => h.text)).toEqual([
      'seed',
      'biasa',
      'tidur',
      'selamat tidur',
    ]);
  });

  it('tidak memutasikan masukan', () => {
    const history: DialogueTurnLike[] = [
      turn('hermes', { text: 'seed' }),
      ...Array.from({ length: 30 }, () => turn('learner', { soft_mode: true })),
    ];
    const snapshot = history.map((h) => ({ ...h }));
    capDialogueHistory(history);
    expect(history).toEqual(snapshot);
  });

  it('array kosong mengembalikan array kosong dan peluapan terdeteksi', () => {
    expect(capDialogueHistory([])).toEqual([]);
    expect(isDialogueHistoryOverflow([])).toBe(false);
    expect(
      isDialogueHistoryOverflow(
        Array.from({ length: MAX_DIALOGUE_TURNS + 1 }, () => turn('learner'))
      )
    ).toBe(true);
  });
});

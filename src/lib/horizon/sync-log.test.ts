import { describe, expect, it } from 'vitest';
import { formatSocraticSyncLine } from './sync-log';

describe('formatSocraticSyncLine', () => {
  it('menyusun baris write lengkap dengan channel', () => {
    const line = formatSocraticSyncLine({
      action: 'write',
      source: 'whatsapp',
      topicId: 'topic-1',
      evaluationId: 'eval-1',
      turnCount: 8,
      channel: 'whatsapp',
    });

    expect(line).toBe(
      '[socratic-sync] write src=whatsapp topic=topic-1 row=eval-1 turns=8 channel=whatsapp'
    );
  });

  it('menyusun baris read dengan padding kolom yang sama', () => {
    const line = formatSocraticSyncLine({
      action: 'read',
      source: 'web',
      topicId: 'topic-1',
      evaluationId: 'eval-1',
      turnCount: 7,
    });

    expect(line).toBe('[socratic-sync] read  src=web topic=topic-1 row=eval-1 turns=7');
    // Tanpa channel untuk read — badge kanal tidak relevan saat membaca.
    expect(line).not.toContain('channel=');
  });

  it('mengganti nilai yang hilang dengan "none", bukan undefined/NaN', () => {
    const line = formatSocraticSyncLine({
      action: 'read',
      source: 'web',
      topicId: null,
      evaluationId: undefined,
      turnCount: Number.NaN,
    });

    expect(line).toBe('[socratic-sync] read  src=web topic=none row=none turns=none');
    expect(line).not.toContain('undefined');
    expect(line).not.toContain('NaN');
  });

  it('menyertakan note bila ada', () => {
    const line = formatSocraticSyncLine({
      action: 'write',
      source: 'web',
      topicId: 't',
      evaluationId: 'e',
      turnCount: 24,
      channel: 'web',
      note: 'trimmed',
    });

    expect(line).toContain('note=trimmed');
  });

  it('tidak pernah memuat isi pesan (hanya id, jumlah, kanal)', () => {
    const line = formatSocraticSyncLine({
      action: 'write',
      source: 'web',
      topicId: 'topic-1',
      evaluationId: 'eval-1',
      turnCount: 3,
      channel: 'web',
    });

    // Kontrak privasi: hanya prefix + 5-6 field teknis yang dipisah spasi.
    const fields = line.replace('[socratic-sync] ', '').split(' ');
    expect(fields).toEqual([
      'write',
      'src=web',
      'topic=topic-1',
      'row=eval-1',
      'turns=3',
      'channel=web',
    ]);
  });
});
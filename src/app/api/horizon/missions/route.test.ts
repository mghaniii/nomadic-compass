import { describe, expect, it } from 'vitest';

import { buildHermesMissionInstruction } from './route';

describe('buildHermesMissionInstruction — intent-only (saran konfigurasi §8)', () => {
  it('memuat nama skill + data misi sebagai intent', () => {
    const instruction = buildHermesMissionInstruction(
      'Selesaikan modul autentikasi',
      'action',
      'Fokus pada session handling'
    );

    expect(instruction).toContain('nomadic_mission_mentor');
    expect(instruction).toContain('Selesaikan modul autentikasi');
    expect(instruction).toContain('action');
    expect(instruction).toContain('Fokus pada session handling');
  });

  it('mengisi notes dengan "-" saat tidak diberikan', () => {
    const instruction = buildHermesMissionInstruction('Bimbingan dosen', 'reminder');
    expect(instruction).toContain('Notes: -');
    expect(instruction).toContain('Bimbingan dosen');
    expect(instruction).toContain('reminder');
  });

  it('tidak lagi menduplikasi kontrak output SKILL.md', () => {
    const instruction = buildHermesMissionInstruction('Modul autentikasi', 'action', 'catatan');

    // Kontrak JSON, label header, dan CTA adalah milik SKILL.md
    // (hermes-engine = source of truth), bukan disalin di Next.js.
    expect(instruction).not.toContain('Keluarkan HANYA JSON');
    expect(instruction).not.toContain('Label header');
    expect(instruction).not.toContain('Call-to-action');
    expect(instruction).not.toContain('Pamong Sokratis');
    expect(instruction).not.toContain('messageText');
    expect(instruction).not.toContain('"motivation"');
  });

  it('tetap meminta JSON valid sesuai format skill', () => {
    const instruction = buildHermesMissionInstruction('Modul autentikasi', 'study');
    expect(instruction).toContain('Return only the JSON defined by the skill');
    expect(instruction).toContain('No code fences');
    expect(instruction).toContain('"category" set to study');
  });

  it('ringkas (intent-only), bukan prompt lengkap', () => {
    const instruction = buildHermesMissionInstruction('Modul autentikasi', 'action', 'catatan');
    expect(instruction.length).toBeLessThan(400);
  });
});

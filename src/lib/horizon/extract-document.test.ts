import { describe, it, expect } from 'vitest';
import {
  extractFileText,
  extractFileTextWithTimeout,
  sanitizeUntrustedText,
  withExtractionTimeout,
} from './extract-document';

describe('withExtractionTimeout', () => {
  it('mengembalikan hasil task bila cepat selesai', async () => {
    const result = await withExtractionTimeout(
      Promise.resolve('teks silabus'),
      5_000,
      'Timeout'
    );
    expect(result).toBe('teks silabus');
  });

  it('menolak dengan pesan timeout bila task menggantung', async () => {
    const hanging = new Promise<string>(() => {});
    await expect(
      withExtractionTimeout(hanging, 60, 'Ekstraksi memakan waktu terlalu lama')
    ).rejects.toThrow('Ekstraksi memakan waktu terlalu lama');
  });
});

describe('extractFileTextWithTimeout', () => {
  it('mengekstrak berkas teks biasa dengan cepat', async () => {
    const file = new File(['Pertemuan 1: Pengantar Sistem Operasi\nPertemuan 2: Penjadwalan CPU'], 'silabus.txt', {
      type: 'text/plain',
    });
    const result = await extractFileTextWithTimeout(file, 5_000);
    expect(result.kind).toBe('text');
    expect(result.text).toContain('Pertemuan 1');
    expect(result.text).toContain('Penjadwalan CPU');
  });
});

describe('extractFileText (txt langsung)', () => {
  it('mengembalikan isi teks utuh dan ter-trim', async () => {
    const file = new File(['  bab 1: pengantar git\n\n  bab 2: branching  '], 'git.md', { type: 'text/markdown' });
    const result = await extractFileText(file);
    expect(result.kind).toBe('text');
    expect(result.text).toBe('bab 1: pengantar git\n\n  bab 2: branching');
  });
});

describe('sanitizeUntrustedText', () => {
  it('menghapus karakter kontrol C0/C1 kecuali tab dan baris baru', () => {
    expect(sanitizeUntrustedText('A\u0007B\u000BC')).toBe('ABC');
    expect(sanitizeUntrustedText('A\tB\nC')).toBe('A\tB\nC');
    expect(sanitizeUntrustedText('A\u007F B\u009B')).toBe('A B');
  });

  it('menghapus penanda arah teks (bidi override) dan karakter zero-width', () => {
    expect(sanitizeUntrustedText('Harga \u202E75 ribu')).toBe('Harga 75 ribu');
    expect(sanitizeUntrustedText('kata\u200Bkan')).toBe('katakan');
    expect(sanitizeUntrustedText('awal\uFEFFakhir')).toBe('awalakhir');
  });

  it('memotong sesuai maxLength dan men-trim hasil', () => {
    // slice(0, maxLength) dahulu, lalu trim — memastikan tidak ada spasi tepi
    expect(sanitizeUntrustedText('  belajar rust  ', 10)).toBe('belajar');
    expect(sanitizeUntrustedText('   \u200B   ')).toBe('');
  });
});

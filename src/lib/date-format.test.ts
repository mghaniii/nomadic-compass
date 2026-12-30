import { describe, expect, it } from 'vitest';
import {
  formatDateLabel,
  parseDateInput,
  parseTimeInput,
  toDateInputValue,
  toTimeInputValue,
} from './date-format';

describe('date-format', () => {
  it('mem-parse dan memformat tanggal lokal tanpa bergeser timezone', () => {
    const date = parseDateInput('2026-12-30');
    expect(date).toBeDefined();
    expect(date?.getFullYear()).toBe(2026);
    expect(date?.getMonth()).toBe(11);
    expect(date?.getDate()).toBe(30);
    expect(toDateInputValue(date)).toBe('2026-12-30');
  });

  it('mengembalikan undefined untuk nilai kosong atau tidak valid', () => {
    expect(parseDateInput('')).toBeUndefined();
    expect(parseDateInput('30-12-2026')).toBeUndefined();
    expect(parseDateInput('2026-02-31')).toBeUndefined();
    expect(parseDateInput('2026-13-01')).toBeUndefined();
  });

  it('mendukung tahun kabisat dan akhir bulan', () => {
    expect(toDateInputValue(parseDateInput('2024-02-29'))).toBe('2024-02-29');
    expect(toDateInputValue(parseDateInput('2026-12-31'))).toBe('2026-12-31');
  });

  it('memberi label tanggal berbahasa Indonesia', () => {
    expect(formatDateLabel('2026-12-30')).toBe('Rab, 30 Des 2026');
    expect(formatDateLabel('')).toBe('');
    expect(formatDateLabel('bukan-tanggal')).toBe('');
  });

  it('mem-parse dan menormalkan jam', () => {
    expect(parseTimeInput('11:00')).toEqual({ hour: '11', minute: '00' });
    expect(parseTimeInput('23:59')).toEqual({ hour: '23', minute: '59' });
    expect(parseTimeInput('24:00')).toBeUndefined();
    expect(parseTimeInput('11.00')).toBeUndefined();
    expect(toTimeInputValue('8', '5')).toBe('08:00');
    expect(toTimeInputValue('13', '15')).toBe('13:15');
  });
});

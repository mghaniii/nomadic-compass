import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  resolveSection,
  searchSections,
  SETTINGS_SECTIONS,
} from './settings-sections';
import {
  loadTags,
  loadTemplates,
  TAG_KEY,
  TEMPLATE_KEY,
} from './learning-preferences';
import { loadStatus } from './whatsapp-status';

afterEach(() => vi.unstubAllGlobals());

describe('Pengaturan', () => {
  it('opens each tab and preserves old links', () => {
    for (const id of SETTINGS_SECTIONS) expect(resolveSection(id)).toBe(id);
    expect(resolveSection('tags')).toBe('fields');
    expect(resolveSection('custom-fields')).toBe('fields');
    expect(resolveSection(null)).toBe('overview');
    expect(resolveSection('unknown')).toBe('overview');
  });

  it('finds settings by label, description and keywords', () => {
    expect(searchSections('  KATA   sandi ')).toEqual(['security']);
    expect(searchSections('gelap')).toEqual(['appearance']);
    expect(searchSections('jadwal')).toEqual(['profile']);
    expect(searchSections('WhatsApp')).toEqual(['whatsapp']);
    expect(searchSections('tidak cocok')).toEqual([]);
  });

  it('uses saved lists, including an intentionally empty one, and handles corrupt storage', () => {
    const storage = new Map([
      [TAG_KEY, '[]'],
      [TEMPLATE_KEY, 'not json'],
    ]);
    vi.stubGlobal('window', {
      localStorage: { getItem: (key: string) => storage.get(key) },
    });
    expect(loadTags()).toEqual([]);
    const defaults = loadTemplates();
    expect(defaults).toHaveLength(4);
    storage.set(TEMPLATE_KEY, JSON.stringify(defaults.slice(0, 1)));
    storage.set(TAG_KEY, '["Buku"]');
    expect(loadTemplates()).toHaveLength(1);
    expect(loadTags()).toEqual(['Buku']);
  });

  it('distinguishes a failed WhatsApp check from a missing or linked number', async () => {
    const fetchStatus = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ success: false }, { status: 503 }))
      .mockResolvedValueOnce(
        Response.json({ success: true, data: { phoneNumber: null } })
      )
      .mockResolvedValueOnce(
        Response.json({ success: true, data: { phoneNumber: '12345678' } })
      );
    vi.stubGlobal('fetch', fetchStatus);
    expect(await loadStatus()).toEqual({ state: 'error', phone: null });
    expect(await loadStatus()).toEqual({ state: 'ok', phone: null });
    expect(await loadStatus()).toEqual({ state: 'ok', phone: '12345678' });
    expect(fetchStatus).toHaveBeenCalledWith(
      '/api/horizon/whatsapp/status',
      expect.objectContaining({ cache: 'no-store' })
    );
  });
});

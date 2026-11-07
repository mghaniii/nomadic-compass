import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { MISSION_CATEGORIES, getCategoryContext, getCategoryLabel, getCategoryDescription } from '../index';

const SKILL_PATH = resolve(__dirname, '../../../../../hermes-engine/skills/nomadic_mission_mentor/SKILL.md');

describe('nomadic_mission_mentor contract sync', () => {
  let skillContent: string;

  beforeAll(() => {
    skillContent = readFileSync(SKILL_PATH, 'utf-8');
  });

  it('skill file exists and is readable', () => {
    expect(skillContent).toBeDefined();
    expect(skillContent.length).toBeGreaterThan(100);
  });

  it('defines 3 mission categories matching SKILL.md', () => {
    const categories = Object.keys(MISSION_CATEGORIES) as Array<keyof typeof MISSION_CATEGORIES>;
    expect(categories).toEqual(['study', 'action', 'reminder']);
  });

  it('category labels match SKILL.md descriptions', () => {
    expect(getCategoryLabel('study')).toBe('Belajar');
    expect(getCategoryLabel('action')).toBe('Bertindak');
    expect(getCategoryLabel('reminder')).toBe('Pengingat');
  });

  it('category descriptions match SKILL.md', () => {
    expect(getCategoryDescription('study')).toContain('Konsep');
    expect(getCategoryDescription('action')).toContain('Aksi Nyata');
    expect(getCategoryDescription('reminder')).toContain('Agenda Fleksibel');
  });

  it('context for prompt matches SKILL.md per-category context', () => {
    const studyContext = getCategoryContext('study');
    const actionContext = getCategoryContext('action');
    const reminderContext = getCategoryContext('reminder');

    expect(studyContext).toContain('belajar mandiri');
    expect(actionContext).toContain('aksi nyata');
    expect(reminderContext).toContain('agenda atau janji temu');
  });

  it('SKILL.md mentions all three category keywords', () => {
    expect(skillContent).toContain('study');
    expect(skillContent).toContain('action');
    expect(skillContent).toContain('reminder');
  });

  it('SKILL.md mentions motivational reasoning requirements', () => {
    expect(skillContent).toContain('motivasi');
    expect(skillContent).toContain('ketenangan pikiran');
    expect(skillContent).toContain('langkah pertama');
    expect(skillContent).toContain('ritme kerja');
  });

  it('SKILL.md mentions WhatsApp orchestration', () => {
    expect(skillContent).toContain('WhatsApp');
    expect(skillContent).toContain('proaktif');
  });
});
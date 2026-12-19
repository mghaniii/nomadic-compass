import { describe, expect, it } from 'vitest';
import { navbarMode } from './landing-navbar';

describe('landing navbar', () => {
  it('collapses only past 80px and expands at the same boundary', () => {
    expect(navbarMode('top', { scrollY: 80 })).toBe('top');
    expect(navbarMode('top', { scrollY: 81 })).toBe('compact');
    expect(navbarMode('compact', { scrollY: 80 })).toBe('top');
    expect(navbarMode('top', { scrollY: -1 })).toBe('top');
  });

  it('keeps the full navbar at the top regardless of pointer or focus', () => {
    expect(navbarMode('top', 'hover')).toBe('top');
    expect(navbarMode('top', 'dismiss')).toBe('top');
  });

  it('closes a hover preview on leave unless the logo was clicked', () => {
    const preview = navbarMode('compact', 'hover');
    expect(preview).toBe('preview');
    expect(navbarMode(preview, 'leave')).toBe('compact');
    expect(navbarMode(navbarMode(preview, 'open'), 'leave')).toBe('open');
  });

  it('opens directly on tap or Enter until dismissal or further scrolling', () => {
    const open = navbarMode('compact', 'open');
    expect(open).toBe('open');
    expect(navbarMode(open, 'dismiss')).toBe('compact');
    expect(navbarMode(open, { scrollY: 200 })).toBe('compact');
    expect(navbarMode(open, { scrollY: 0 })).toBe('top');
  });
});

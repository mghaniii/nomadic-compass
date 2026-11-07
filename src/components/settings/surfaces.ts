/**
 * Settings surface palette — single source of truth for the settings page.
 * Mirrors the Sidebar's floating glass dock exactly so every surface feels
 * like it belongs to the same "glass" family.
 *
 * Light:  #fcf9f2 base, #f6f3ec surface, #ebe8e1 inset, #e5e2db border
 * Dark:   #0c1416 base, slate-900/60 surface, white/8 inset, white/10 border
 */
export const glassCard =
  'bg-[#f6f3ec] dark:bg-slate-900/60 backdrop-blur-xl border border-[#e5e2db] dark:border-white/10';

export const insetSurface = 'bg-[#ebe8e1] dark:bg-white/8';

export const brandBorder = 'border-[#e5e2db] dark:border-white/10';

export const hoverSurface = 'hover:bg-[#ebe8e1] dark:hover:bg-white/8';
---
name: Nomadic Compass / Ruang Hening
colors:
  surface: '#fcf9f2'
  surface-dim: '#dcdad3'
  surface-bright: '#fcf9f2'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f6f3ec'
  surface-container: '#f0eee6'
  surface-container-high: '#ebe8e1'
  surface-container-highest: '#e5e2db'
  on-surface: '#1c1c17'
  on-surface-variant: '#424849'
  inverse-surface: '#2c3133'
  inverse-on-surface: '#edf1f3'
  outline: '#73787a'
  outline-variant: '#c2c7c9'
  surface-tint: '#4f6167'
  primary: '#16282d'
  on-primary: '#ffffff'
  primary-container: '#2c3e43'
  on-primary-container: '#95a9af'
  inverse-primary: '#b6cad0'
  secondary: '#496457'
  on-secondary: '#ffffff'
  secondary-container: '#cbead9'
  on-secondary-container: '#4f6a5d'
  tertiary: '#4b1000'
  on-tertiary: '#ffffff'
  tertiary-container: '#69250f'
  on-tertiary-container: '#ee8b6d'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#d2e6ec'
  primary-fixed-dim: '#b6cad0'
  on-primary-fixed: '#0b1e23'
  on-primary-fixed-variant: '#384a4f'
  secondary-fixed: '#cbead9'
  secondary-fixed-dim: '#afcdbd'
  on-secondary-fixed: '#052016'
  on-secondary-fixed-variant: '#324c40'
  tertiary-fixed: '#ffdbd0'
  tertiary-fixed-dim: '#ffb59f'
  on-tertiary-fixed: '#3a0a00'
  on-tertiary-fixed-variant: '#793019'
  background: '#f6fafc'
  on-background: '#171c1e'
  surface-variant: '#dfe3e5'
typography:
  display:
    fontFamily: Plus Jakarta Sans
    fontSize: 48px
    fontWeight: '700'
    lineHeight: 56px
    letterSpacing: -0.02em
  display-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 34px
    fontWeight: '700'
    lineHeight: 42px
    letterSpacing: -0.015em
  headline-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 32px
    fontWeight: '600'
    lineHeight: 40px
    letterSpacing: -0.015em
  headline-lg-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 26px
    fontWeight: '600'
    lineHeight: 34px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
  title-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
  body-lg:
    fontFamily: Inter
    fontSize: 18px
    fontWeight: '400'
    lineHeight: 28px
  body-md:
    fontFamily: Inter
    fontSize: 15px
    fontWeight: '400'
    lineHeight: 24px
  body-sm:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 20px
  label-md:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '500'
    lineHeight: 18px
    letterSpacing: 0.01em
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.04em
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  space-xxs: 0.25rem
  space-xs: 0.5rem
  space-sm: 0.75rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
  space-2xl: 3rem
  space-3xl: 4rem
  page-margin-mobile: 1rem
  page-margin-tablet: 1.5rem
  page-margin-desktop: 3rem
  grid-gutter-mobile: 0.75rem
  grid-gutter-tablet: 1rem
  grid-gutter-desktop: 1.5rem
---

## Brand & Style
The brand identity conveys a contemplative, grounded, and intellectual ethos tailored for lifelong learners, deep thinkers, and self-directed researchers. Moving away from frantic, dopamine-heavy productivity interfaces, it embodies "mindful cognition"—an intentional, serene space that blends organic warmth with structural discipline.

The visual style merges **Warm Modernism** with subtle **Cosmic Minimalism**:
- **Palette & Atmosphere:** Warm mineral tones (deep slate teal, sage green, and terra-cotta clay) layered over cream/parchment surfaces (`#fcf9f2`).
- **Quiet Focus:** Ample breathing room, soft micro-interactions (such as the rhythmic breathing dot pulse), and low-contrast borders instead of stark divider lines.
- **Intellectual Depth:** Editorial clarity elevated by philosophical typography, astronomical line-art motifs, and tactile knowledge artifacts.

## Colors
The color hierarchy is anchored around natural, earth-derived minerals rather than artificial brights:

- **Primary (`#16282d` / `#2c3e43`):** Deep oceanic slate. Used for atmospheric anchor hero modules, strong actions, navigation marks, and deep contemplation highlights.
- **Secondary (`#496457` / `#cbead9`):** Forest sage and pale celadon. Communicates grounded balance, steady progress, biological flow, and mental tranquility.
- **Tertiary (`#69250f` / `#ffdbd0` / `#ee8b6d`):** Sunburnt terracotta and warm clay. Reserved for energetic awareness, active streaks, critical alerts, and mindful break nudges.
- **Surface Scale:** Warm parchment progression starting at `#fcf9f2` (base canvas), using `#ffffff` for elevated content cards (`surface-container-lowest`), and descending to `#f0eee6` / `#e5e2db` for soft insets, progress tracks, and dividers.

## Typography
Typography is paired to balance welcoming editorial character with precise utilitarian legibility:

- **Headings & Display (`Plus Jakarta Sans`):** Warm geometric sans with softened terminals that avoids sterile tech aesthetics. Negative letter spacing (`-0.01em` to `-0.02em`) is applied to titles above 20px to ensure tight cohesion in contemplation quotes and section anchors.
- **Body & Functional UI (`Inter`):** Clean, neutral, high-legibility workhorse for multi-line reflections, neuroscientific annotations, and tabular retention stats.
- **Metadata & Micro-Labels:** Set in uppercase or small cap tracking with letter-spacing up to `+0.04em` at `11px`, paired occasionally with monospace numerals for coordinates, timestamps, and recall percentages.

## Layout & Spacing
The layout follows a disciplined fluid modular Bento grid paired with an ergonomic fixed vertical navigation rail:

- **Rail Navigation:** Fixed left-docked rail with a fixed width of `5rem` (80px), shifting the main stage to `pl-20` on desktop screens.
- **Bento Hierarchy:** Primary workspace uses a standard 12-column grid system with 24px (`1.5rem`) desktop gutters:
  - Hero Contemplation row: 8-column primary hero card paired with a 4-column contextual insight card.
  - Manifestation Pipeline: 4-column sequential progression (1 column per stage on desktop; 2 columns on tablet; 1 column on mobile).
  - Analytical Bento: 5-column learning path, 3-column circadian health monitor, 4-column mental canvas.
  - Knowledge Base: 6-column memory retention split alongside 6-column neurobiology discovery.
- **Responsive Adaptations:**
  - **Desktop (>= 1024px):** 12-column bento, 80px side rail, 32px canvas padding.
  - **Tablet (640px - 1023px):** Bento modules collapse into 2-column stacked units; headers collapse search actions.
  - **Mobile (< 640px):** Single-column stack, side rail transitions to bottom sheet navigation, spacing shifts to `space-md` (16px).

## Elevation & Depth
Elevation in this system eschews heavy drop shadows in favor of **Tonal Layering** and **Atmospheric Glassmorphism**:

- **Tonal Stepping:** Surfaces elevate by brightness. The background canvas sits at `#fcf9f2`. Floating cards rise to `#ffffff` (`surface-container-lowest`) with extremely diffuse, low-opacity ambient shadows: `shadow-[0_1px_8px_rgba(0,0,0,0.04)]` or `shadow-sm`.
- **Hero Immersion:** Dark contrast elements (`#16282d`) utilize inner gradients (`from-primary via-primary-container/80 to-surface-tint/20`) accented with atmospheric celestial blur highlights (`bg-secondary/15 blur-3xl`).
- **Frosted Glass (Backdrop Filters):** Top app bar and quick floating triggers use `bg-surface/80 backdrop-blur-xl` and `bg-surface-container-lowest/10 backdrop-blur-md` with subtle border hairpins (`border-surface-container-lowest/10`).
- **Interactive States:** Lifted elements transition via scale or subtle border glow rather than hard vertical shadow displacement (e.g., `ring-2 ring-secondary/30`).

## Shapes
The shape language relies on soft, ergonomic corners that promote psychological ease without appearing juvenile or cartoonish:

- **Base Radius (`rounded-DEFAULT`):** `0.25rem` (4px) for subtle badges, key indicators, and status chips.
- **Medium Radius (`rounded-lg`):** `0.5rem` (8px) for buttons, search boxes, nested internal metric containers, and image thumbnails.
- **Card & Bento Radius (`rounded-xl`):** `0.75rem` (12px) for primary layout modules, nav rail icons, and standalone cards.
- **Pill Radius (`rounded-full`):** `9999px` for category tags, biological cadence pills, active recall filters, and progress bars.

## Components

### Buttons
- **Primary Action:** Solid background (`bg-primary text-on-primary`), `rounded-xl`, `px-space-lg py-2.5`, accompanied by `font-label-md` font weight 600. Hover shifts subtly to `bg-primary-container`.
- **Secondary / Ghost Action:** Built from `bg-surface-container text-on-surface` with hover transition to `bg-surface-container-high`.
- **Text / Inline Link:** Framed by `text-secondary` with hover shift to `text-primary`, paired with small directional glyphs (`arrow_forward`, `north_east`).

### Status Badges & Chips
- **Sirkadian & Awareness Chips:** Rounded-full pill wrappers (`px-space-sm py-1`), using tonal pairs:
  - Sage status: `bg-secondary-container/50 text-secondary` with a pulsating breathing dot (`animate-breathe`).
  - Warm alert/streak: `bg-tertiary-fixed text-on-tertiary-fixed-variant`.
- **Filter Tags:** Active state uses `bg-secondary text-on-secondary shadow-sm`; inactive state uses `bg-surface-container text-on-surface-variant hover:bg-surface-container-high`.

### Bento Cards
- Outer wrapper set to `rounded-xl bg-surface-container-lowest p-space-xl shadow-sm border-0`.
- Internal sections separated into inset sub-modules using `bg-surface-container-low p-space-md rounded-xl`.
- Card footers feature subtle dividers (`border-t border-surface-container pt-space-md`).

### Progress Trackers & Pipelines
- **Progress Track:** Full-width track `h-2 rounded-full bg-surface-container-highest overflow-hidden` with a `bg-secondary` fill.
- **Pipeline Step Card:** `rounded-xl bg-surface-container-lowest p-space-lg` with a top status chip (`Langkah 0X`), title, descriptive summary, and an active step highlight marked by `ring-2 ring-secondary/30`.

### Data Lists (Memory Retention)
- Clean, minimal row presentation without harsh horizontal rules.
- Row structure: Topic name truncated to the left (`font-body-sm`), accompanied by a color-coded percentage badge on the right (`text-secondary` for high mastery, `text-tertiary-container` for fading retention).
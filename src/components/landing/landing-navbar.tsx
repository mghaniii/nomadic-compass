'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useLayoutEffect, useRef, useState } from 'react';

type Mode = 'top' | 'compact' | 'preview' | 'open';
type Action = { scrollY: number } | 'hover' | 'leave' | 'open' | 'dismiss';

export function navbarMode(mode: Mode, action: Action): Mode {
  if (typeof action === 'object') return action.scrollY > 80 ? 'compact' : 'top';
  if (mode === 'top') return mode;
  if (action === 'open') return 'open';
  if (action === 'dismiss') return 'compact';
  if (action === 'hover' && mode === 'compact') return 'preview';
  if (action === 'leave' && mode === 'preview') return 'compact';
  return mode;
}

export function LandingNavbar() {
  const [mode, setMode] = useState<Mode>('top');
  const trigger = useRef<HTMLButtonElement>(null);
  const brand = useRef<HTMLAnchorElement>(null);
  const restoreFocus = useRef(false);
  const compact = mode === 'compact';

  function dispatch(action: Action) {
    setMode((current) => navbarMode(current, action));
  }

  useLayoutEffect(() => {
    function onScroll() {
      dispatch({ scrollY: window.scrollY });
    }

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useLayoutEffect(() => {
    if (mode === 'open') brand.current?.focus({ preventScroll: true });
    if (restoreFocus.current) {
      trigger.current?.focus({ preventScroll: true });
      restoreFocus.current = false;
    }
  }, [mode]);

  return (
    <header className="landing-header">
      <nav
        className="landing-nav"
        aria-label="Navigasi utama"
        data-mode={mode}
        onPointerLeave={() => dispatch('leave')}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            dispatch('dismiss');
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !compact && mode !== 'top') {
            restoreFocus.current = true;
            dispatch('dismiss');
          }
        }}
      >
        <Image
          className="landing-nav__logo"
          src="/images/logo.png"
          alt=""
          width={40}
          height={40}
          priority
        />
        <button
          ref={trigger}
          type="button"
          className="landing-nav__trigger"
          aria-label="Buka navigasi Nomadic Compass"
          aria-controls="landing-menu"
          aria-expanded={!compact}
          tabIndex={compact ? 0 : -1}
          onPointerMove={(event) => {
            if (event.pointerType === 'mouse') dispatch('hover');
          }}
          onClick={() => dispatch('open')}
        />
        <div id="landing-menu" className="landing-nav__content" inert={compact}>
          <a
            ref={brand}
            className="landing-brand"
            href="#beranda"
            aria-label="Nomadic Compass, beranda"
          >
            Nomadic Compass
          </a>
          <div className="landing-nav__links">
            <a href="#filosofi">Filosofi</a>
            <a href="#pendekatan">Pendekatan</a>
            <a href="#cara-kerja">Cara Kerja</a>
          </div>
          <Link className="landing-nav__cta" href="/signup">
            Mulai Sekarang
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </nav>
    </header>
  );
}

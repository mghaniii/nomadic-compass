'use client';

import { useEffect } from 'react';

const TRACKED_SECTION_IDS = [
  'beranda',
  'filosofi',
  'pendekatan',
  'cara-kerja',
  'mulai-belajar',
];

export function LandingScrollEffects() {
  useEffect(() => {
    const header = document.querySelector('.landing-header');
    const navLinks = Array.from(
      document.querySelectorAll<HTMLAnchorElement>('.landing-nav__links a[href^="#"]')
    );
    const allInternalLinks = Array.from(
      document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')
    );
    const sections = TRACKED_SECTION_IDS.map((id) =>
      document.getElementById(id)
    ).filter((el): el is HTMLElement => Boolean(el));

    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    function onScroll() {
      const scrollY = window.scrollY || window.pageYOffset;
      if (header) {
        header.classList.toggle('is-scrolled', scrollY > 15);
      }
    }

    function getHeaderOffset() {
      if (!header) return 70;
      return header.getBoundingClientRect().height + 12;
    }

    let pulseTimer: ReturnType<typeof setTimeout> | undefined;

    function smoothScrollTo(targetElement: HTMLElement, hash: string) {
      const headerOffset = getHeaderOffset();
      const elementTop =
        targetElement.getBoundingClientRect().top + window.scrollY;
      const targetScrollTop = Math.max(0, elementTop - headerOffset);

      window.scrollTo({
        top: targetScrollTop,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });

      targetElement.classList.remove('section-pulse');
      void targetElement.offsetWidth;
      targetElement.classList.add('section-pulse');

      if (pulseTimer) clearTimeout(pulseTimer);
      pulseTimer = setTimeout(() => {
        targetElement.classList.remove('section-pulse');
      }, 1100);

      if (history.pushState) {
        history.pushState(null, '', hash);
      }
    }

    function setActiveNav(activeId: string) {
      navLinks.forEach((link) => {
        const href = link.getAttribute('href');
        if (href === `#${activeId}`) {
          link.classList.add('is-active');
          link.setAttribute('aria-current', 'location');
        } else {
          link.classList.remove('is-active');
          link.removeAttribute('aria-current');
        }
      });
    }

    const handleLinkClick = (e: Event) => {
      const link = e.currentTarget as HTMLAnchorElement;
      const href = link.getAttribute('href');
      if (!href || href === '#' || !href.startsWith('#')) return;

      const targetId = href.substring(1);
      const targetElement = document.getElementById(targetId);

      if (targetElement) {
        e.preventDefault();
        smoothScrollTo(targetElement, href);
        if (TRACKED_SECTION_IDS.includes(targetId)) {
          setActiveNav(targetId);
        }
      }
    };

    allInternalLinks.forEach((link) =>
      link.addEventListener('click', handleLinkClick)
    );

    let observer: IntersectionObserver | null = null;
    const handleFallbackScrollspy = () => {
      const scrollPosition = window.scrollY + getHeaderOffset() + 20;
      let currentId = 'beranda';
      for (const section of sections) {
        const top = section.offsetTop;
        const height = section.offsetHeight;
        if (scrollPosition >= top && scrollPosition < top + height) {
          currentId = section.id;
          break;
        }
      }
      setActiveNav(currentId);
    };

    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              setActiveNav(entry.target.id);
            }
          });
        },
        {
          root: null,
          rootMargin: '-25% 0px -50% 0px',
          threshold: [0, 0.2, 0.5],
        }
      );
      sections.forEach((sec) => observer?.observe(sec));
    } else {
      window.addEventListener('scroll', handleFallbackScrollspy, { passive: true });
    }

    const learningStepsContainer = document.querySelector('.learning-steps');
    const trackLine = document.querySelector<HTMLElement>('.learning-steps__line');
    const lineFill = document.getElementById('learning-path-fill');
    const stepItems = Array.from(document.querySelectorAll('.learning-step'));

    function updateLearningPathLine() {
      if (!learningStepsContainer || !lineFill || stepItems.length === 0) return;

      const firstIcon = stepItems[0].querySelector('.learning-step__icon');
      const lastIcon =
        stepItems[stepItems.length - 1].querySelector('.learning-step__icon');

      if (!firstIcon || !lastIcon) return;

      const containerRect = learningStepsContainer.getBoundingClientRect();
      const firstRect = firstIcon.getBoundingClientRect();
      const lastRect = lastIcon.getBoundingClientRect();

      const startY = firstRect.top + firstRect.height / 2;
      const endY = lastRect.top + 16;
      const totalDistance = Math.max(0, endY - startY);

      if (totalDistance <= 0) return;

      if (trackLine) {
        const topOffset = startY - containerRect.top;
        trackLine.style.top = `${topOffset}px`;
        trackLine.style.height = `${totalDistance}px`;
        trackLine.style.bottom = 'auto';
      }

      const triggerY = window.innerHeight * 0.65;
      let progress = 0;
      if (triggerY <= startY) {
        progress = 0;
      } else if (triggerY >= endY) {
        progress = 100;
      } else {
        progress = ((triggerY - startY) / totalDistance) * 100;
      }

      lineFill.style.height = `${Math.min(100, Math.max(0, progress))}%`;

      stepItems.forEach((step, index) => {
        const icon = step.querySelector('.learning-step__icon');
        if (!icon) return;
        const iconRect = icon.getBoundingClientRect();
        const thresholdY =
          index === stepItems.length - 1
            ? iconRect.top + 12
            : iconRect.top + iconRect.height / 2;

        step.classList.toggle('is-active', triggerY >= thresholdY);
      });
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('scroll', updateLearningPathLine, { passive: true });
    window.addEventListener('resize', updateLearningPathLine, { passive: true });
    onScroll();
    updateLearningPathLine();

    return () => {
      if (pulseTimer) clearTimeout(pulseTimer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('scroll', updateLearningPathLine);
      window.removeEventListener('resize', updateLearningPathLine);
      window.removeEventListener('scroll', handleFallbackScrollspy);
      allInternalLinks.forEach((link) =>
        link.removeEventListener('click', handleLinkClick)
      );
      observer?.disconnect();
    };
  }, []);

  return null;
}

/**
 * Small, dependency-free motion helpers. Content is never hidden from anyone who cannot see the
 * motion: without IntersectionObserver, or with reduced motion, it simply shows.
 */
import { useEffect, useRef, useState } from 'react';

/**
 * Marks an element to rise into view the first time it is scrolled to. Spread the result onto the
 * element: `<section {...useReveal()}>`. Children with `data-draw` (such as the bridge line) draw
 * themselves at the same moment.
 */
export function useReveal<T extends HTMLElement = HTMLElement>(options: { margin?: string } = {}) {
  const ref = useRef<T>(null);
  // Without an observer (old browsers, tests) there is nothing to wait for.
  const [shown, setShown] = useState(() => typeof IntersectionObserver === 'undefined');
  const margin = options.margin ?? '0px 0px -12% 0px';

  useEffect(() => {
    const element = ref.current;
    if (!element || shown) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      // Any edge in view counts, so a section taller than the screen still starts on time.
      { rootMargin: margin, threshold: 0 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [margin, shown]);

  return { ref, 'data-reveal': shown ? 'shown' : 'hidden' } as const;
}

/** True once the page has scrolled past `offset` pixels, for a header that tightens. */
export function useScrolled(offset = 12): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > offset);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [offset]);
  return scrolled;
}

/**
 * Lifts the intro screen in index.html once the app has drawn and its fonts are in, but not
 * before it has been seen for a moment, so it never flickers.
 */
export function finishIntro(minimumMs = 1300): void {
  const root = document.documentElement;
  if (root.classList.contains('cb-intro-done')) {
    root.classList.add('cb-ready');
    return;
  }
  const fonts = document.fonts?.ready ?? Promise.resolve();
  const cap = new Promise((resolve) => setTimeout(resolve, 2500));
  void Promise.race([fonts, cap]).then(() => {
    const wait = Math.max(0, minimumMs - performance.now());
    setTimeout(() => {
      root.classList.add('cb-ready');
      // Once the screen has lifted, pages stop waiting for it.
      setTimeout(() => root.classList.add('cb-intro-done'), 900);
    }, wait);
  });
}

/** How long a page's first motion should wait for the intro screen to lift, in milliseconds. */
export function introDelay(): number {
  if (typeof document === 'undefined') return 0;
  return document.documentElement.classList.contains('cb-intro-done') ? 80 : 1700;
}

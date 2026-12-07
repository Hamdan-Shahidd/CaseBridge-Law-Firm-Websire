/**
 * Light or dark, for the whole app. The choice is kept in localStorage; until someone chooses,
 * the device's own setting decides. A script in index.html applies it before the first paint, so
 * the page never flashes the other theme.
 */
import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

const KEY = 'cb-theme';
const listeners = new Set<() => void>();

function stored(): Theme | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function systemTheme(): Theme {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function apply(theme: Theme): void {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.style.colorScheme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#0b1322' : '#f6f2ea');
  listeners.forEach((listener) => listener());
}

export function currentTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Follow the device while the person has not chosen.
  const media =
    typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  const follow = () => {
    if (!stored()) apply(systemTheme());
  };
  media?.addEventListener('change', follow);
  return () => {
    listeners.delete(listener);
    media?.removeEventListener('change', follow);
  };
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme, () => 'light');
}

/**
 * Switches theme. With `from` (the button that was pressed), the new theme spreads out from it in
 * a circle where the browser supports view transitions and motion is welcome.
 */
export function setTheme(theme: Theme, from?: { x: number; y: number }): void {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Private windows may refuse storage; the theme still changes for this visit.
  }
  const still =
    typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!from || still || typeof document.startViewTransition !== 'function') {
    apply(theme);
    return;
  }
  const radius = Math.hypot(
    Math.max(from.x, innerWidth - from.x),
    Math.max(from.y, innerHeight - from.y),
  );
  const root = document.documentElement;
  root.dataset.themeSwitch = 'on';
  const transition = document.startViewTransition(() => apply(theme));
  void transition.ready.then(() => {
    root.animate(
      {
        clipPath: [
          `circle(0px at ${from.x}px ${from.y}px)`,
          `circle(${radius}px at ${from.x}px ${from.y}px)`,
        ],
      },
      {
        duration: 700,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        pseudoElement: '::view-transition-new(root)',
      },
    );
  });
  void transition.finished.finally(() => delete root.dataset.themeSwitch);
}

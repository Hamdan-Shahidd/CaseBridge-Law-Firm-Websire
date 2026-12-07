import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import '@/i18n';
import { server } from './server';

// Pages load lazily, and the first load in a test file can take a few seconds when the machine is
// busy. The default 1-second wait made those first tests fail at random.
configure({ asyncUtilTimeout: 5000 });

// jsdom has no layout, so it lacks ResizeObserver, which Radix checkboxes use inside forms.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Nor does it scroll: React Router's ScrollRestoration calls scrollTo on every page change.
window.scrollTo = () => {};

// Nor does it draw: the ink behind the home page's name simply stays off.
HTMLCanvasElement.prototype.getContext = () => null;

// Fail on any request a test did not mock.
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));

afterEach(() => {
  cleanup();
  server.resetHandlers();
});

afterAll(() => server.close());

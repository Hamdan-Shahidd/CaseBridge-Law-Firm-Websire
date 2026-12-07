import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      // The page shares the API's origin, so uploads (XMLHttpRequest, which jsdom guards with a
      // CORS pre-check) reach the mock API as fetch requests do.
      environmentOptions: { jsdom: { url: 'http://localhost:4000' } },
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      // Load the stylesheet for real (Vitest skips CSS by default), so the contrast test can
      // read the design tokens with `index.css?raw`.
      css: { include: [/index\.css/] },
    },
  }),
);

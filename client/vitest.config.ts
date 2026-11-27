import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      // Load the stylesheet for real (Vitest skips CSS by default), so the contrast test can
      // read the design tokens with `index.css?raw`.
      css: { include: [/index\.css/] },
    },
  }),
);

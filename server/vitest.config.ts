import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    globalSetup: ['src/test/global-setup.ts'],
    // The default process pool crashes at random on Windows (exit code 0xC0000409) once this many
    // files run in parallel, even files that touch no database. Worker threads are stable.
    pool: 'threads',
    // Password hashing and the in-memory database make some tests slower than the default allows.
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});

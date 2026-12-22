import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Three.js alone is larger than Vite's default warning limit.
  build: { chunkSizeWarningLimit: 1000 },
  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Drawing and wiring need a browser: the end-to-end tests cover them.
      exclude: ['src/**/*.test.ts', 'src/render/**', 'src/main.ts'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});

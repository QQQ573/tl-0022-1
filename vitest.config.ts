import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/utils/timezone.ts', 'src/utils/overlap.ts'],
    },
  },
  resolve: {
    alias: {
      '@': '/src',
    },
  },
});

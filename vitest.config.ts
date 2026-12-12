import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'json-summary'],
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.d.ts', 'src/parser/types.ts', 'src/sample/**'],
      thresholds: {
        lines: 92,
        statements: 90,
        functions: 90,
        branches: 82,
      },
    },
  },
});

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.ts'],
    coverage: {
      include: ['src/background/**/*.ts', 'src/types/messages.ts'],
      reporter: ['text', 'text-summary'],
    },
  },
  resolve: {
    extensions: ['.ts', '.js'],
  },
});

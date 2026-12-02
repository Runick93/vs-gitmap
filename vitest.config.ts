import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'node',
          include: ['tests/unit/**/*.test.ts'],
          exclude: ['tests/unit/webview/**'],
        },
      },
      {
        test: {
          name: 'webview',
          environment: 'jsdom',
          include: ['tests/unit/webview/**/*.test.ts'],
        },
      },
    ],
  },
});

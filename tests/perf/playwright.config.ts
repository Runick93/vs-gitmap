// Playwright runs only the browser measurement of AC-45 (zoom and pan at 60 FPS): it needs the
// bundle of the webview (`npm run build`) and measures it in a real browser, outside VS Code.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: ['webview-fps.test.ts', 'webview-behavior.test.ts'],
  timeout: 240_000,
  workers: 1,
  reporter: 'list',
  use: {
    headless: true,
    viewport: { width: 1280, height: 800 },
  },
});

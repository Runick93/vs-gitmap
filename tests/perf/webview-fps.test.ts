// AC-45: zoom and pan stay at 60 FPS. The bundle of the webview runs in a Playwright browser,
// fed with a repository of 5,000 commits laid out by the real code (harness/snapshot.ts), and
// during 10 s the wheel and the right button are exercised on every frame. At least 95 % of
// the frames must keep the pace of the display (no frame may take more than 1.5 frames).
//
// Measured on 2026-12-02: Intel Core i7-8700T (12 logical cores), 16 GB, Windows 11, headless
// Chromium of Playwright 1.65 (60 Hz): 602 frames in 10 s, 100 % on pace, median 16.7 ms,
// p95 16.7 ms, max 16.8 ms.
import { expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeSnapshotFile } from './harness/snapshot';

const DURATION_MS = 10_000;
const FRAME_MS = 1000 / 60;
const REQUIRED = 0.95;

test.beforeAll(async () => {
  expect(
    existsSync(join(__dirname, '..', '..', 'dist', 'webview', 'main.js')),
    'run `npm run build` first',
  ).toBe(true);
  await writeSnapshotFile(5000);
});

test('zoom and pan keep 60 FPS on 5,000 commits (AC-45)', async ({ page }) => {
  await page.goto(pathToFileURL(join(__dirname, 'harness', 'index.html')).href);
  // The page runs in a browser: its code is given as text, so this file needs no DOM types.
  await page.waitForFunction('window.__rendered !== null', null, { timeout: 60_000 });
  const rendered = (await page.evaluate('window.__rendered')) as { commits: number } | null;
  expect(rendered?.commits).toBe(5000);

  // Let the first frames settle before measuring.
  await page.waitForTimeout(500);
  const result = (await page.evaluate(`window.__measure(${DURATION_MS})`)) as {
    frames: number[];
    zooms: string[];
  };
  const { frames } = result;

  const onPace = frames.filter((ms) => ms <= FRAME_MS * 1.5).length / frames.length;
  const sorted = [...frames].sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
  console.log(
    `AC-45 ${frames.length} frames in ${DURATION_MS / 1000} s: ${(onPace * 100).toFixed(1)} % on pace, ` +
      `median ${sorted[Math.floor(sorted.length / 2)]?.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, max ${sorted[sorted.length - 1]?.toFixed(1)} ms`,
  );

  // The map really moved: the zoom went through many levels, and not just the initial 100 %.
  expect(result.zooms.length).toBeGreaterThan(10);
  expect(frames.length).toBeGreaterThan(300);
  await page.screenshot({ path: join(__dirname, 'harness', '.generated', 'map.png') });
  expect(onPace).toBeGreaterThanOrEqual(REQUIRED);
});

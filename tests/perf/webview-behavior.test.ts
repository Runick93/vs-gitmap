// Behaviour of the real bundle of the webview in a browser (US9, US10): search by hash, hiding a
// branch from the legend, and moving through the graph with the keyboard. The bundle runs in the
// harness page with a small repository, fed by the same code that the extension uses.
import { expect, test, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeSnapshotFile } from './harness/snapshot';

async function open(page: Page): Promise<void> {
  await page.goto(pathToFileURL(join(__dirname, 'harness', 'index.html')).href);
  await page.waitForFunction('window.__rendered !== null', null, { timeout: 60_000 });
}

/** A hash that the snapshot holds, taken from the first block that lists them. */
async function someHash(page: Page): Promise<string> {
  return (await page.evaluate(`(() => {
    const find = (value) => {
      if (Array.isArray(value)) return null;
      if (value && typeof value === 'object') {
        if (Array.isArray(value.hash) && typeof value.hash[0] === 'string') return value.hash[3] ?? value.hash[0];
        for (const inner of Object.values(value)) { const found = find(inner); if (found) return found; }
      }
      return null;
    };
    for (const block of window.__GITMAP_SNAPSHOT.blocks) { const found = find(block); if (found) return found; }
    return null;
  })()`)) as string;
}

test.beforeAll(async () => {
  expect(
    existsSync(join(__dirname, '..', '..', 'dist', 'webview', 'main.js')),
    'run `npm run build` first',
  ).toBe(true);
  await writeSnapshotFile(60);
});

test('searching a hash prefix finds the commit and says so (AC-39)', async ({ page }) => {
  await open(page);
  const hash = await someHash(page);
  const search = page.locator('.bar-search');
  await search.fill(hash.slice(0, 8));
  await search.press('Enter');
  await expect(page.locator('.bar-search-status')).toContainText('1');
  await search.fill('zzzzzz');
  await search.press('Enter');
  await expect(page.locator('.bar-search-status')).not.toHaveText('');
});

test('the webview lists its branches for the view and hides and shows one on request (AC-41)', async ({
  page,
}) => {
  await open(page);
  const lastBranches = (): Promise<{ items: { name: string }[]; hidden: string[] }> =>
    page.evaluate(
      `window.__sent.filter((message) => message.type === 'branches').at(-1)`,
    ) as Promise<{ items: { name: string }[]; hidden: string[] }>;
  await expect.poll(async () => (await lastBranches())?.items.length ?? 0).toBeGreaterThan(0);
  const name = (await lastBranches()).items[0]?.name ?? '';
  expect(await page.locator('.legend').count()).toBe(0);

  await page.evaluate(
    `window.postMessage({ type: 'toggleBranch', name: ${JSON.stringify(name)} }, '*')`,
  );
  await expect.poll(async () => (await lastBranches()).hidden).toEqual([name]);
  await page.evaluate(
    `window.postMessage({ type: 'toggleBranch', name: ${JSON.stringify(name)} }, '*')`,
  );
  await expect.poll(async () => (await lastBranches()).hidden).toEqual([]);
});

test('the arrows move the selection and announce it to screen readers (AC-62)', async ({
  page,
}) => {
  await open(page);
  const area = page.locator('.area');
  await area.focus();
  const announcer = page.locator('.sr-only[aria-live]');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(announcer).not.toHaveText('');
  const before = await announcer.textContent();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => announcer.textContent()).not.toBe(before);
});

test('+ and - change the zoom (AC-63)', async ({ page }) => {
  await open(page);
  await page.locator('.area').focus();
  const zoom = page.locator('.zoom-percent');
  const start = await zoom.textContent();
  await page.keyboard.press('+');
  await expect.poll(async () => zoom.textContent()).not.toBe(start);
});

test('the "Commit details" tab asks for its texts, shows the selected commit and sends its actions (RF-47)', async ({
  page,
}) => {
  await page.goto(pathToFileURL(join(__dirname, 'harness', 'details.html')).href);
  await expect
    .poll(async () => page.evaluate(`window.__sent.some((m) => m.type === 'ready')`))
    .toBe(true);
  const hash = 'a'.repeat(40);
  await page.evaluate(`window.postMessage({ type: 'detailsInit', l10n: {} }, '*')`);
  await page.evaluate(`window.postMessage({ type: 'detailsShow', commit: {
    hash: '${hash}', short: 'aaaaaaa', kind: 'commit', branch: 'main', title: 'Fix the thing',
    refs: [], parents: [] } }, '*')`);
  await expect(page.locator('.strip')).toContainText('Fix the thing');
  await expect(page.locator('.strip')).toContainText('aaaaaaa');
  await expect(page.locator('.strip-grip')).toBeHidden();

  await page.getByText('View changes').click();
  expect(await page.evaluate(`window.__sent.at(-1)`)).toEqual({ type: 'openChanges', hash });
});

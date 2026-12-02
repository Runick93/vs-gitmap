// US1: open a local repository (AC-03 to AC-06). Every test verifies that the repository
// does not change (AC-16) through `withRepo`.
import * as assert from 'node:assert';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import * as vscode from 'vscode';
import type { OpenFolderResult } from '../../src/shared/types';
import { linear, worktree } from '../fixtures/scenarios';
import { openTabLabels, waitForTab, withRepo } from './helpers/harness';

async function openFolder(path: string): Promise<OpenFolderResult> {
  return await vscode.commands.executeCommand<OpenFolderResult>(
    'gitmap.openFolder',
    vscode.Uri.file(path),
  );
}

function mapTabs(name: string): string[] {
  return openTabLabels().filter((label) => label === `GitMap · ${name}`);
}

suite('open a repository (US1)', () => {
  test('a valid folder opens a map tab and enters the list (AC-03)', async () => {
    await withRepo(linear, async ({ repo, api, recorder }) => {
      const result = await openFolder(repo.dir);
      assert.strictEqual(result.outcome, 'opened');

      await recorder.waitForMessage('status', 'toWebview');
      await waitForTab('GitMap · repo');
      assert.deepStrictEqual(mapTabs('repo'), ['GitMap · repo']);
      const list = await api.getRepositories();
      assert.strictEqual(list.length, 1);
      assert.strictEqual(list[0]?.name, 'repo');
      assert.strictEqual(list[0]?.source, 'added');
    });
  });

  test('the webview greets with ready and gets init before any status', async () => {
    await withRepo(linear, async ({ repo, recorder }) => {
      await openFolder(repo.dir);
      await recorder.waitForMessage('status', 'toWebview');
      const types = recorder.events.map(
        (e) => `${e.direction}:${(e.message as { type: string }).type}`,
      );
      assert.ok(types.indexOf('fromWebview:ready') >= 0, types.join(','));
      assert.ok(types.indexOf('fromWebview:ready') < types.indexOf('toWebview:init'));
      assert.ok(types.indexOf('toWebview:init') < types.indexOf('toWebview:status'));
    });
  });

  test('a folder without .git is rejected and nothing is added (AC-04)', async () => {
    const plain = mkdtempSync(join(tmpdir(), 'gitmap-plain-'));
    try {
      await withRepo(linear, async ({ api }) => {
        const result = await openFolder(plain);
        assert.deepStrictEqual(result, { outcome: 'rejected', reason: 'notRepository' });
        assert.deepStrictEqual(await api.getRepositories(), []);
        assert.deepStrictEqual(
          openTabLabels().filter((label) => label.startsWith('GitMap')),
          [],
        );
      });
    } finally {
      await rm(plain, { recursive: true, force: true });
    }
  });

  test('a subfolder of a repository is rejected (AC-04)', async () => {
    await withRepo(linear, async ({ repo, api }) => {
      const result = await openFolder(join(repo.dir, 'docs'));
      assert.deepStrictEqual(result, { outcome: 'rejected', reason: 'notRepository' });
      assert.deepStrictEqual(await api.getRepositories(), []);
    });
  });

  test('the root of a worktree, whose .git is a file, opens normally (AC-05)', async () => {
    await withRepo(worktree, async ({ repo, api }) => {
      const result = await openFolder(repo.dir);
      assert.strictEqual(result.outcome, 'opened');
      assert.strictEqual((await api.getRepositories()).length, 1);
      await waitForTab('GitMap · wt');
      assert.deepStrictEqual(mapTabs('wt'), ['GitMap · wt']);
    });
  });

  test('the same folder spelled differently focuses the existing map (AC-06)', async () => {
    await withRepo(linear, async ({ repo, api }) => {
      const first = await openFolder(repo.dir);
      assert.strictEqual(first.outcome, 'opened');
      await waitForTab('GitMap · repo');

      const respelled =
        process.platform === 'win32' || process.platform === 'darwin'
          ? repo.dir.toUpperCase() + sep
          : repo.dir + sep;
      const second = await openFolder(respelled);
      assert.strictEqual(second.outcome, 'focused');
      assert.strictEqual(
        second.outcome === 'focused' && first.outcome === 'opened' && second.key,
        first.key,
      );
      assert.strictEqual((await api.getRepositories()).length, 1);
      assert.strictEqual(mapTabs('repo').length, 1);
    });
  });
});

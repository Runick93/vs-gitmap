// US7: several maps at once (AC-12, AC-13, FR-009, FR-010). The webview is played by the test.
import * as assert from 'node:assert';
import * as vscode from 'vscode';
import type { ExtensionMessage } from '../../src/shared/protocol';
import type { OpenFolderResult, RepoEntry, ViewState } from '../../src/shared/types';
import { repoKey } from '../../src/repos/path-key';
import { buildRepo } from '../fixtures/builder';
import { linearSpec } from '../fixtures/scenarios';
import { openTabLabels, withRepos, type ReposContext } from './helpers/harness';

const linear = () => buildRepo(linearSpec(3));

async function open(context: ReposContext, index: number): Promise<RepoEntry> {
  const repo = context.repos[index];
  assert.ok(repo);
  const before = context.recorder.messages('rendered', 'fromWebview').length;
  const result = await vscode.commands.executeCommand<OpenFolderResult>(
    'gitmap.openFolder',
    vscode.Uri.file(repo.dir),
  );
  assert.ok(result.outcome === 'opened' || result.outcome === 'focused');
  if (result.outcome === 'opened') {
    await context.recorder.waitFor(
      () => context.recorder.messages('rendered', 'fromWebview').length > before,
      60_000,
    );
  }
  const key = await repoKey(repo.dir);
  const entry = (await context.api.getRepositories()).find((item) => item.key === key);
  assert.ok(entry);
  return entry;
}

const mapTabs = (): string[] => openTabLabels().filter((label) => label.startsWith('GitMap'));

suite('several maps at once (US7)', () => {
  test('a map keeps its zoom, pan and selection when the user goes to another tab (AC-12)', async () => {
    await withRepos([linear, linear], async (context) => {
      const a = await open(context, 0);
      const state: ViewState = {
        repoKey: a.path,
        zoom: 2,
        panX: 40,
        panY: -15,
        selected: context.repos[0]?.sha('c2') ?? null,
        hiddenBranches: [],
        search: '',
      };
      // What the webview reports when the user zooms, pans and selects.
      await context.api.postFromWebview(a.key, { type: 'viewState', state });

      await open(context, 1);
      // Going back to A: its webview is built again and the extension gives it the view it had.
      const inits = (): number => context.recorder.messages('init', 'toWebview').length;
      const before = inits();
      await vscode.commands.executeCommand('gitmap.openEntry', a);
      await context.recorder.waitFor(() => inits() > before, 30_000);
      const last = context.recorder
        .messages('init', 'toWebview')
        .filter((event) => event.repoKey === a.key)
        .at(-1)?.message as Extract<ExtensionMessage, { type: 'init' }>;
      assert.deepStrictEqual(last.state, state);
    });
  });

  test('closing a tab leaves the others, and the repository stays in the list (FR-010)', async () => {
    await withRepos([linear, linear, linear], async (context) => {
      for (const index of [0, 1, 2]) await open(context, index);
      assert.strictEqual(context.api.getOpenMaps().length, 3);
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
      const deadline = Date.now() + 5000;
      while (context.api.getOpenMaps().length !== 2 && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.strictEqual(context.api.getOpenMaps().length, 2);
      assert.strictEqual((await context.api.getRepositories()).length, 3);
    });
  });

  test('"Close all maps" closes every map and keeps the list (AC-13)', async () => {
    await withRepos([linear, linear, linear], async (context) => {
      for (const index of [0, 1, 2]) await open(context, index);
      await vscode.commands.executeCommand('gitmap.closeAllMaps');
      assert.deepStrictEqual(context.api.getOpenMaps(), []);
      const deadline = Date.now() + 5000;
      while (mapTabs().length > 0 && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.deepStrictEqual(mapTabs(), []);
      assert.strictEqual((await context.api.getRepositories()).length, 3);
    });
  });

  test('removing a repository from the list closes its map, and the last one leaves the list empty (AC-13)', async () => {
    await withRepos([linear, linear], async (context) => {
      const first = await open(context, 0);
      const second = await open(context, 1);
      await vscode.commands.executeCommand('gitmap.removeRepo', first);
      assert.deepStrictEqual(context.api.getOpenMaps(), [second.key]);
      assert.deepStrictEqual(
        (await context.api.getRepositories()).map((entry) => entry.key),
        [second.key],
      );
      await vscode.commands.executeCommand('gitmap.removeRepo', second);
      assert.deepStrictEqual(context.api.getOpenMaps(), []);
      // No repository and no workspace repository: the empty state of FR-002.
      assert.deepStrictEqual(await context.api.getRepositories(), []);
      assert.deepStrictEqual(await context.api.getRepositoryItems(), []);
    });
  });

  test('opening the same repository twice focuses its map: one map per repository (FR-008)', async () => {
    await withRepos([linear], async (context) => {
      await open(context, 0);
      const second = await vscode.commands.executeCommand<OpenFolderResult>(
        'gitmap.openFolder',
        vscode.Uri.file(context.repos[0]?.dir ?? ''),
      );
      assert.strictEqual(second.outcome, 'focused');
      assert.strictEqual(context.api.getOpenMaps().length, 1);
    });
  });
});

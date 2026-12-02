// US7: recover the session after restarting VS Code (AC-14, AC-15, FR-011, SC-007). A restart
// cannot happen inside the test, so each map tab is brought back as VS Code does it: the saved
// state of its webview goes to the serializer of the extension.
import * as assert from 'node:assert';
import { realpath, rm } from 'node:fs/promises';
import * as vscode from 'vscode';
import type { ExtensionMessage } from '../../src/shared/protocol';
import type { OpenFolderResult, ViewState } from '../../src/shared/types';
import { repoKey } from '../../src/repos/path-key';
import { buildRepo } from '../fixtures/builder';
import { stripSpec } from '../fixtures/scenarios';
import { closeAllEditors, withRepos, type ReposContext } from './helpers/harness';
import { assertUnchanged, takeSnapshot } from './helpers/readonly';

const strip = () => buildRepo(stripSpec());

async function addRepo(context: ReposContext, index: number): Promise<void> {
  const before = context.recorder.messages('rendered', 'fromWebview').length;
  await vscode.commands.executeCommand<OpenFolderResult>(
    'gitmap.openFolder',
    vscode.Uri.file(context.repos[index]?.dir ?? ''),
  );
  await context.recorder.waitFor(
    () => context.recorder.messages('rendered', 'fromWebview').length > before,
    60_000,
  );
}

const stateOf = (path: string, selected: string | null, zoom = 1): ViewState => ({
  repoKey: path,
  zoom,
  panX: 12,
  panY: 34,
  selected,
  hiddenBranches: [],
  search: '',
});

const mapLabels = (): string[] =>
  vscode.window.tabGroups.all
    .flatMap((group) => group.tabs.map((tab) => tab.label))
    .filter((label) => label.startsWith('GitMap'));

suite('recovering the session (US7)', () => {
  test('brings back every map with its view, and the added repositories stay (AC-14)', async function () {
    this.timeout(120_000);
    await withRepos([strip, strip, strip], async (context) => {
      const snapshots = await Promise.all(context.repos.map((repo) => takeSnapshot(repo.dir)));
      for (const index of [0, 1, 2]) await addRepo(context, index);
      const saved = context.repos.map((repo, i) =>
        stateOf(repo.dir, repo.sha('c2'), i === 1 ? 1.75 : 1),
      );
      for (const [i, entry] of (await context.api.getRepositories()).entries()) {
        await context.api.postFromWebview(entry.key, { type: 'viewState', state: saved[i] });
      }

      // The window closes: every map goes away, the list of added repositories does not.
      await closeAllEditors();
      assert.deepStrictEqual(context.api.getOpenMaps(), []);
      assert.strictEqual((await context.api.getRepositories()).length, 3);

      // The window opens again: VS Code gives each tab back with its saved state.
      for (const state of saved) await context.api.restoreMap(state);
      assert.strictEqual(context.api.getOpenMaps().length, 3);
      // The tabs take their titles a moment later.
      const deadline = Date.now() + 5000;
      while (
        !(mapLabels().length === 3 && mapLabels().every((label) => label === 'GitMap · repo')) &&
        Date.now() < deadline
      ) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.strictEqual(mapLabels().length, 3);
      assert.ok(
        mapLabels().every((label) => label === 'GitMap · repo'),
        mapLabels().join(' | '),
      );

      // VS Code revives a hidden tab when it is shown: showing each one makes it load and receive
      // its own view.
      const entries = await context.api.getRepositories();
      for (const [i, entry] of entries.entries()) {
        await vscode.commands.executeCommand('gitmap.openEntry', entry);
        await context.recorder.waitFor(
          () =>
            context.recorder
              .messages('init', 'toWebview')
              .some(
                (event) =>
                  event.repoKey === entry.key &&
                  JSON.stringify((event.message as { state?: unknown }).state) ===
                    JSON.stringify(saved[i]),
              ),
          60_000,
        );
      }

      // Nothing was created inside the repositories (SC-007).
      await closeAllEditors();
      for (const [i, repo] of context.repos.entries()) {
        const before = snapshots[i];
        assert.ok(before);
        assertUnchanged(before, await takeSnapshot(repo.dir));
      }
    });
  });

  test('a map whose folder was deleted shows "No Data" and the other one loads (AC-15)', async function () {
    this.timeout(120_000);
    // The repository that disappears is not one of the harness: it checks only the other one.
    const doomed = await strip();
    try {
      await withRepos([strip], async (context) => {
        const kept = context.repos[0];
        assert.ok(kept);
        for (const dir of [kept.dir, doomed.dir]) {
          const before = context.recorder.messages('rendered', 'fromWebview').length;
          await vscode.commands.executeCommand('gitmap.openFolder', vscode.Uri.file(dir));
          await context.recorder.waitFor(
            () => context.recorder.messages('rendered', 'fromWebview').length > before,
            60_000,
          );
        }
        // Real paths, as the extension saves them: a deleted folder cannot be resolved later.
        const keptPath = await realpath(kept.dir);
        const doomedPath = await realpath(doomed.dir);
        const keptKey = await repoKey(keptPath);
        const doomedKey = await repoKey(doomedPath);
        const states = [stateOf(keptPath, null), stateOf(doomedPath, null)];
        await closeAllEditors();
        // The folder disappears from the disk before VS Code starts again (its list entry stays).
        await rm(doomed.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

        for (const state of states) await context.api.restoreMap(state);
        const statuses = (key: string): ExtensionMessage[] =>
          context.recorder
            .messages('status', 'toWebview')
            .filter((event) => event.repoKey === key)
            .map((event) => event.message as ExtensionMessage);

        await context.recorder.waitFor(
          () => statuses(doomedKey).some((m) => m.type === 'status' && m.status === 'nodata'),
          30_000,
        );
        const missing = statuses(doomedKey).find(
          (m) => m.type === 'status' && m.status === 'nodata',
        );
        assert.strictEqual(missing?.type === 'status' ? missing.reason : null, 'missing');
        await context.recorder.waitFor(
          () => statuses(keptKey).some((m) => m.type === 'status' && m.status === 'ready'),
          30_000,
        );
      });
    } finally {
      await doomed.dispose();
    }
  });

  test('a tab whose saved state cannot be used is closed, and a second tab of one repository too', async () => {
    await withRepos([strip], async (context) => {
      const repo = context.repos[0];
      assert.ok(repo);
      await context.api.restoreMap({ nonsense: true });
      assert.deepStrictEqual(context.api.getOpenMaps(), []);
      await context.api.restoreMap(stateOf(repo.dir, null));
      await context.api.restoreMap(stateOf(repo.dir, null));
      assert.strictEqual(context.api.getOpenMaps().length, 1);
    });
  });
});

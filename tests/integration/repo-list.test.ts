// US7: the list of repositories (AC-10, AC-11, FR-007). The repositories of the workspace show up
// by themselves; the added ones come from "Open Folder". Every test also checks that nothing
// changes in the repositories (AC-16). Folders are compared by key: on Windows the same folder
// can be spelled with its short or its long name.
import * as assert from 'node:assert';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { repoKey } from '../../src/repos/path-key';
import type { OpenFolderResult } from '../../src/shared/types';
import { buildRepo, newRoot } from '../fixtures/builder';
import { linearSpec } from '../fixtures/scenarios';
import { addToWorkspace, withRepos } from './helpers/harness';

const linear = () => buildRepo(linearSpec(2));
const named = (name: string) => () => buildRepo({ ...linearSpec(2), dir: join(newRoot(), name) });

const keys = async (paths: string[]): Promise<string[]> =>
  (await Promise.all(paths.map((path) => repoKey(path)))).sort();

suite('the list of repositories (US7)', () => {
  test('shows the repositories of the workspace without "Open Folder" (AC-10)', async () => {
    await withRepos([linear, linear], async ({ repos, api, recorder }) => {
      for (const repo of repos) await addToWorkspace(repo.dir);
      const entries = await api.getRepositories();
      assert.deepStrictEqual(
        entries.map((entry) => entry.key).sort(),
        await keys(repos.map((repo) => repo.dir)),
      );
      assert.ok(entries.every((entry) => entry.source === 'workspace'));

      // Activating one opens its map.
      const entry = entries[0];
      assert.ok(entry);
      await vscode.commands.executeCommand('gitmap.openEntry', entry);
      await recorder.waitFor(
        (event) =>
          event.repoKey === entry.key &&
          event.direction === 'fromWebview' &&
          (event.message as { type?: string }).type === 'rendered',
        60_000,
      );
      assert.deepStrictEqual(api.getOpenMaps(), [entry.key]);
    });
  });

  test('two repositories called "app" show the full path of each one (AC-11)', async () => {
    await withRepos([named('app'), named('app')], async ({ repos, api }) => {
      for (const repo of repos) await addToWorkspace(repo.dir);
      const items = await api.getRepositoryItems();
      assert.deepStrictEqual(
        items.map((item) => item.label),
        ['app', 'app'],
      );
      assert.deepStrictEqual(
        await keys(items.map((item) => item.tooltip)),
        await keys(repos.map((repo) => repo.dir)),
      );
      assert.notStrictEqual(items[0]?.tooltip, items[1]?.tooltip);
    });
  });

  test('a folder of the workspace that is not a repository is not listed', async () => {
    await withRepos([linear], async ({ repos, api }) => {
      await addToWorkspace(newRoot('gitmap-plain-'));
      await addToWorkspace(repos[0]?.dir ?? '');
      const entries = await api.getRepositories();
      assert.deepStrictEqual(
        entries.map((entry) => entry.key),
        await keys([repos[0]?.dir ?? '']),
      );
    });
  });

  test('an added repository is marked as added, and one of the workspace cannot be removed', async () => {
    await withRepos([linear, linear], async ({ repos, api }) => {
      await addToWorkspace(repos[0]?.dir ?? '');
      const result = await vscode.commands.executeCommand<OpenFolderResult>(
        'gitmap.openFolder',
        vscode.Uri.file(repos[1]?.dir ?? ''),
      );
      assert.strictEqual(result.outcome, 'opened');
      const kinds = new Map<string, string>();
      for (const item of await api.getRepositoryItems()) {
        kinds.set(await repoKey(item.tooltip), item.contextValue);
      }
      assert.strictEqual(kinds.get(await repoKey(repos[0]?.dir ?? '')), 'gitmap.repo.workspace');
      assert.strictEqual(kinds.get(await repoKey(repos[1]?.dir ?? '')), 'gitmap.repo.added');
      // The command ignores a repository that is not an added one.
      const workspaceEntry = (await api.getRepositories()).find(
        (entry) => entry.source === 'workspace',
      );
      await vscode.commands.executeCommand('gitmap.removeRepo', workspaceEntry);
      assert.strictEqual((await api.getRepositories()).length, 2);
    });
  });

  test('a repository that is both in the workspace and added is listed once', async () => {
    await withRepos([linear], async ({ repos, api }) => {
      await vscode.commands.executeCommand(
        'gitmap.openFolder',
        vscode.Uri.file(repos[0]?.dir ?? ''),
      );
      await addToWorkspace(repos[0]?.dir ?? '');
      const entries = await api.getRepositories();
      assert.strictEqual(entries.length, 1);
      assert.strictEqual(entries[0]?.source, 'workspace');
    });
  });
});

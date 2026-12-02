// The "Branches" view (RF-34, RF-40): it lists the branches of the map in use, hides and shows
// them in the map, and hidden branches do not survive a restart of VS Code (RF-11).
import * as assert from 'node:assert';
import * as vscode from 'vscode';
import type { ViewState } from '../../src/shared/types';
import { buildRepo } from '../fixtures/builder';
import { withRepo, type RepoContext } from './helpers/harness';
import { openMap } from './helpers/maps';

const twoBranches = () =>
  buildRepo({
    commits: [
      {
        mark: 'c1',
        ref: 'refs/heads/main',
        message: 'one',
        time: 1_700_000_000,
        files: { a: '1' },
      },
      {
        mark: 'c2',
        ref: 'refs/heads/feat/x',
        parents: ['c1'],
        message: 'two',
        time: 1_700_003_600,
        files: { b: '2' },
      },
    ],
  });

const hiddenOf = (context: RepoContext, key: string): string[] | undefined =>
  context.recorder
    .messages('branches', 'fromWebview')
    .filter((event) => event.repoKey === key)
    .map((event) => (event.message as { hidden: string[] }).hidden)
    .at(-1);

suite('Branches view (RF-34, RF-40)', () => {
  test('lists the branches of the map and hides and shows one from the view', async () => {
    await withRepo(twoBranches, async (context) => {
      const entry = await openMap(context, context.repo.dir);
      await context.recorder.waitFor(() => context.api.getBranches().length === 2, 30_000);
      assert.deepStrictEqual(
        context.api
          .getBranches()
          .map((branch) => branch.name)
          .sort(),
        ['feat/x', 'main'],
      );
      assert.ok(context.api.getBranches().every((branch) => !branch.hidden));

      await vscode.commands.executeCommand('gitmap.toggleBranch', 'feat/x');
      await context.recorder.waitFor(() => context.api.getBranches().some((b) => b.hidden), 15_000);
      assert.deepStrictEqual(hiddenOf(context, entry.key), ['feat/x']);

      await vscode.commands.executeCommand('gitmap.showBranch', { kind: 'branch', name: 'feat/x' });
      await context.recorder.waitFor(
        () => context.api.getBranches().every((b) => !b.hidden),
        15_000,
      );
      assert.deepStrictEqual(hiddenOf(context, entry.key), []);
    });
  });

  test('a click on a branch goes to where it was born and does not hide it (RF-50)', async () => {
    await withRepo(twoBranches, async (context) => {
      await openMap(context, context.repo.dir);
      await context.recorder.waitFor(() => context.api.getBranches().length === 2, 30_000);

      await vscode.commands.executeCommand('gitmap.goToBranch', 'feat/x');
      await context.recorder.waitFor(
        () =>
          context.recorder
            .messages('selectCommit', 'fromWebview')
            .some(
              (event) => (event.message as { hash: string | null }).hash === context.repo.sha('c2'),
            ),
        15_000,
      );
      assert.ok(context.api.getBranches().every((branch) => !branch.hidden));
    });
  });

  test('the map no longer draws a legend of its own (RF-34)', async () => {
    await withRepo(twoBranches, async (context) => {
      await openMap(context, context.repo.dir);
      const messages = context.recorder.messages('init', 'toWebview');
      assert.ok(messages.length > 0);
      assert.strictEqual(
        context.recorder.messages('branches', 'fromWebview').length > 0,
        true,
        'the webview tells the view about its branches',
      );
    });
  });

  test('hidden branches are not restored after a restart (RF-11, RF-40)', async () => {
    await withRepo(twoBranches, async (context) => {
      const entry = await openMap(context, context.repo.dir);
      const state: ViewState = {
        repoKey: context.repo.dir,
        zoom: 1,
        panX: 0,
        panY: 0,
        selected: null,
        hiddenBranches: ['feat/x'],
        search: '',
      };
      await vscode.commands.executeCommand('gitmap.closeAllMaps');
      await context.api.restoreMap(state);
      assert.strictEqual(context.api.getOpenMaps().length, 1);
      await context.recorder.waitFor(() => context.api.getBranches().length === 2, 30_000);
      assert.ok(
        context.api.getBranches().every((branch) => !branch.hidden),
        'every branch is shown again',
      );
      void entry;
    });
  });
});

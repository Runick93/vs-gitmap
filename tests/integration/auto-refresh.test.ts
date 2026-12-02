// US8: the map keeps itself up to date (AC-27, AC-28, AC-70, FR-018, FR-019). The "terminal" is
// the `git` of the fixture, run from the test. The test tells the harness about each change it
// makes (`rebaseline`), so the check of AC-16 still catches anything the extension writes.
import * as assert from 'node:assert';
import * as vscode from 'vscode';
import type { ViewState } from '../../src/shared/types';

import { buildRepo } from '../fixtures/builder';
import { linearSpec } from '../fixtures/scenarios';
import { withRepo, withRepos } from './helpers/harness';
import { endsOf, openMap, untilMap } from './helpers/maps';

const linear = () => buildRepo(linearSpec(3));

suite('the map keeps itself up to date (US8)', () => {
  test('a commit and a branch change from outside show up within 1 second (AC-27)', async () => {
    await withRepo(linear, async (context) => {
      const entry = await openMap(context, context.repo.dir);
      assert.strictEqual(endsOf(context, entry.key).at(-1)?.counts.commits, 3);

      // A commit from "a terminal".
      await context.repo.git('commit', '--allow-empty', '-m', 'from the terminal');
      await context.rebaseline();
      const commitMs = await untilMap(context, entry.key, (end) => end.counts.commits === 4);
      assert.ok(commitMs < 1000, `the commit took ${commitMs} ms to show up`);

      // A branch change from "a terminal".
      await context.repo.git('branch', 'feature');
      await context.repo.git('checkout', 'feature');
      await context.rebaseline();
      const branchMs = await untilMap(context, entry.key, (end) => end.head?.branch === 'feature');
      assert.ok(branchMs < 1000, `the branch change took ${branchMs} ms to show up`);
    });
  });

  test('one operation makes one update, not one per file it touches (FR-018)', async () => {
    await withRepo(linear, async (context) => {
      const entry = await openMap(context, context.repo.dir);
      const before = endsOf(context, entry.key).length;
      await context.repo.git('commit', '--allow-empty', '-m', 'one');
      await context.rebaseline();
      await untilMap(context, entry.key, (end) => end.counts.commits === 4);
      // Nothing else arrives for the same operation.
      await new Promise((resolve) => setTimeout(resolve, 1200));
      assert.strictEqual(endsOf(context, entry.key).length, before + 1);
    });
  });

  test('"Refresh" reads the repository again, from the command and from the button (AC-28)', async () => {
    await withRepo(linear, async (context) => {
      const entry = await openMap(context, context.repo.dir);
      const before = endsOf(context, entry.key).length;
      await vscode.commands.executeCommand('gitmap.refresh');
      await context.recorder.waitFor(() => endsOf(context, entry.key).length > before, 30_000);
      const afterCommand = endsOf(context, entry.key).length;
      await context.api.postFromWebview(entry.key, { type: 'refresh' });
      await context.recorder.waitFor(
        () => endsOf(context, entry.key).length > afterCommand,
        30_000,
      );
      // The statuses of an update: "updating" and then "ready".
      const statuses = context.recorder
        .messages('status', 'toWebview')
        .map((event) => (event.message as { status: string }).status);
      assert.ok(statuses.includes('updating'));
      assert.strictEqual(statuses.at(-1), 'ready');
    });
  });

  test('an update from outside asks to centre the view on HEAD, keeping the zoom (AC-70)', async () => {
    await withRepo(linear, async (context) => {
      const entry = await openMap(context, context.repo.dir);
      const state: ViewState = {
        repoKey: context.repo.dir,
        zoom: 2,
        panX: 40,
        panY: 10,
        selected: context.repo.sha('c2'),
        hiddenBranches: [],
        search: '',
      };
      await context.api.postFromWebview(entry.key, { type: 'viewState', state });
      await context.repo.git('commit', '--allow-empty', '-m', 'new head');
      await context.rebaseline();
      await untilMap(context, entry.key, (end) => end.counts.commits === 4);
      // The webview keeps its zoom when it places the view (tests of the webview state).
      assert.strictEqual(endsOf(context, entry.key).at(-1)?.recenterOnHead, true);
    });
  });

  test('a hidden map is not read; it is updated when it is shown again (FR-018)', async () => {
    await withRepos([linear, linear], async (context) => {
      const [first, second] = context.repos;
      assert.ok(first && second);
      const hidden = await openMap(context, first.dir);
      await openMap(context, second.dir);
      // The second one is in front now: the map of the first is hidden.
      const reads = endsOf(context, hidden.key).length;

      await first.git('commit', '--allow-empty', '-m', 'while hidden');
      await context.rebaseline(0);
      await new Promise((resolve) => setTimeout(resolve, 2000));
      assert.strictEqual(endsOf(context, hidden.key).length, reads);

      // Shown again: it reads and shows the new commit.
      await vscode.commands.executeCommand('gitmap.openEntry', hidden);
      await untilMap(context, hidden.key, (end) => end.counts.commits === 4, 30_000);
    });
  });
});

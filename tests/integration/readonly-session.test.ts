// US11: the whole session leaves the repository as it was (AC-16, constitution principle I).
// Every integration test already compares the snapshot of `.git` and the working tree through
// `withRepo`; this suite uses everything the extension offers so far in a single session, and
// proves with a control write that the comparison really notices a change.
import * as assert from 'node:assert';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as vscode from 'vscode';
import type { ExtensionMessage } from '../../src/shared/protocol';
import type { OpenFolderResult } from '../../src/shared/types';
import { buildRepo } from '../fixtures/builder';
import {
  changesScenario,
  developPullRequestSpec,
  stripScenario,
  stripSpec,
} from '../fixtures/scenarios';
import { closeAllEditors, withRepo, type RepoContext } from './helpers/harness';
import { assertUnchanged, diffSnapshots, isUnchanged, takeSnapshot } from './helpers/readonly';

async function rendered(context: RepoContext, after: number): Promise<void> {
  await context.recorder.waitFor(
    () => context.recorder.messages('rendered', 'fromWebview').length > after,
    60_000,
  );
}

suite('read-only guarantee of a whole session (US11)', () => {
  test('opening, navigating, inspecting and refreshing change nothing (AC-16)', async () => {
    await withRepo(stripScenario, async (context) => {
      const result = await vscode.commands.executeCommand<OpenFolderResult>(
        'gitmap.openFolder',
        vscode.Uri.file(context.repo.dir),
      );
      assert.strictEqual(result.outcome, 'opened');
      await rendered(context, 0);
      const [entry] = await context.api.getRepositories();
      assert.ok(entry);
      const post = (message: unknown): Promise<void> =>
        context.api.postFromWebview(entry.key, message);

      // Navigate: the commands of the map.
      await vscode.commands.executeCommand('gitmap.fitView');
      await vscode.commands.executeCommand('gitmap.resetView');

      // Inspect every commit: select it, read its detail, copy its hash.
      for (const mark of ['c1', 'c2', 'u1', 'm1']) {
        const hash = context.repo.sha(mark);
        await post({ type: 'selectCommit', hash });
        await post({ type: 'requestDetail', hash });
        await post({ type: 'copyHash', hash });
      }
      await post({ type: 'selectCommit', hash: null });
      await post({ type: 'setStripHeight', height: 300 });

      // Refresh and wait for the map to be drawn again.
      const drawn = context.recorder.messages('rendered', 'fromWebview').length;
      await post({ type: 'refresh' });
      await context.recorder.waitFor(
        (e) =>
          e.direction === 'toWebview' &&
          (e.message as ExtensionMessage).type === 'status' &&
          (e.message as Extract<ExtensionMessage, { type: 'status' }>).status === 'updating',
      );
      await context.recorder.waitFor(
        () =>
          context.recorder
            .messages('status', 'toWebview')
            .some(
              (e, index, all) =>
                index > 0 &&
                (all[index - 1]?.message as { status?: string }).status === 'updating' &&
                (e.message as { status?: string }).status === 'ready',
            ),
        60_000,
      );
      void drawn;

      // Every detail was answered with a detail, so the session really read the repository.
      const details = context.recorder.messages('commitDetail', 'toWebview');
      assert.strictEqual(details.length, 4);
      assert.ok(details.every((e) => (e.message as { detail?: unknown }).detail !== undefined));
      await closeAllEditors();
      // `withRepo` compares the snapshot of `.git` and of the working tree now.
    });
  });

  test('opening diffs and the changes of commits change nothing either (AC-16, US6)', async () => {
    await withRepo(changesScenario, async (context) => {
      await vscode.commands.executeCommand<OpenFolderResult>(
        'gitmap.openFolder',
        vscode.Uri.file(context.repo.dir),
      );
      await rendered(context, 0);
      const [entry] = await context.api.getRepositories();
      assert.ok(entry);
      const post = (message: unknown): Promise<void> =>
        context.api.postFromWebview(entry.key, message);

      // Every commit: its changes, and the diff of every file on the list.
      for (const mark of ['c1', 'c2', 'c3', 'c4', 'c5', 'm1']) {
        const hash = context.repo.sha(mark);
        await post({ type: 'selectCommit', hash });
        await post({ type: 'openChanges', hash });
        const changes = await context.api.getChanges();
        for (const file of changes.files) await context.api.openChangedFile(file.path);
      }
      // The second parent of the merge.
      await context.api.pickParentIndex(1);
      const second = await context.api.getChanges();
      for (const file of second.files) await context.api.openChangedFile(file.path);
      await post({ type: 'selectCommit', hash: null });

      // A diff was opened, so the reading of both sides really happened.
      const opened = vscode.window.tabGroups.all
        .flatMap((group) => group.tabs)
        .filter((tab) => tab.input instanceof vscode.TabInputTextDiff);
      assert.ok(opened.length > 0);
      await closeAllEditors();
    });
  });

  test('a session on a repository with merges and develop changes nothing either', async () => {
    await withRepo(
      () => buildRepo(developPullRequestSpec()),
      async (context) => {
        await vscode.commands.executeCommand<OpenFolderResult>(
          'gitmap.openFolder',
          vscode.Uri.file(context.repo.dir),
        );
        await rendered(context, 0);
        const [entry] = await context.api.getRepositories();
        assert.ok(entry);
        for (const mark of ['m0', 'pr1', 'pr2', 'rel']) {
          await context.api.postFromWebview(entry.key, {
            type: 'requestDetail',
            hash: context.repo.sha(mark),
          });
        }
        assert.strictEqual(context.recorder.messages('commitDetail', 'toWebview').length, 4);
      },
    );
  });

  test('the control write is noticed by the comparison (the helper is not blind)', async () => {
    const repo = await buildRepo(stripSpec());
    try {
      const before = await takeSnapshot(repo.dir);
      assertUnchanged(before, await takeSnapshot(repo.dir));

      // A write in the working tree, and another one inside of `.git`.
      await writeFile(join(repo.dir, 'control.txt'), 'written by the control\n');
      await writeFile(join(repo.dir, '.git', 'gitmap-control'), 'x\n');
      const after = await takeSnapshot(repo.dir);
      const diff = diffSnapshots(before, after);
      assert.strictEqual(isUnchanged(diff), false);
      assert.ok(diff.created.includes('control.txt'));
      assert.ok(diff.created.includes('.git/gitmap-control'));
      assert.throws(() => assertUnchanged(before, after), /control\.txt/);
    } finally {
      await repo.dispose();
    }
  });

  test('no .vscode folder is created in the repository', async () => {
    await withRepo(stripScenario, async (context) => {
      await vscode.commands.executeCommand<OpenFolderResult>(
        'gitmap.openFolder',
        vscode.Uri.file(context.repo.dir),
      );
      await rendered(context, 0);
      const entries = await vscode.workspace.fs.readDirectory(vscode.Uri.file(context.repo.dir));
      assert.ok(!entries.some(([name]) => name === '.vscode'));
    });
  });
});

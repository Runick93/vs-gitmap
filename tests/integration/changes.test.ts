// US6: the "Commit changes" view and the native diff (AC-34, AC-38 to AC-42). The webview is
// played by the test. Every test also checks that the repository does not change (AC-16).
import * as assert from 'node:assert';
import * as vscode from 'vscode';
import type { ChangesSnapshot, OpenFolderResult } from '../../src/shared/types';
import { changesScenario } from '../fixtures/scenarios';
import { withRepo, type RepoContext } from './helpers/harness';

async function openMap(context: RepoContext): Promise<string> {
  const drawn = context.recorder.messages('rendered', 'fromWebview').length;
  const result = await vscode.commands.executeCommand<OpenFolderResult>(
    'gitmap.openFolder',
    vscode.Uri.file(context.repo.dir),
  );
  assert.notStrictEqual(result.outcome, 'rejected');
  await context.recorder.waitFor(
    () => context.recorder.messages('rendered', 'fromWebview').length > drawn,
    60_000,
  );
  const [entry] = await context.api.getRepositories();
  assert.ok(entry, 'the repository is in the list');
  return entry.key;
}

/** Plays the webview: selects the commit and asks for its changes (what a double click does). */
async function openChanges(context: RepoContext, key: string, mark: string): Promise<void> {
  const hash = context.repo.sha(mark);
  await context.api.postFromWebview(key, { type: 'selectCommit', hash });
  await context.api.postFromWebview(key, { type: 'openChanges', hash });
}

function diffTabs(): Array<{ tab: vscode.Tab; input: vscode.TabInputTextDiff; column: number }> {
  return vscode.window.tabGroups.all.flatMap((group) =>
    group.tabs.flatMap((tab) =>
      tab.input instanceof vscode.TabInputTextDiff && tab.input.original.scheme === 'gitmap-blob'
        ? [{ tab, input: tab.input, column: group.viewColumn }]
        : [],
    ),
  );
}

async function waitForDiff(label: string): Promise<ReturnType<typeof diffTabs>[number]> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const found = diffTabs().find((entry) => entry.tab.label === label);
    if (found) return found;
    if (Date.now() > deadline) {
      throw new Error(`no diff tab "${label}"; open: ${diffTabs().map((d) => d.tab.label)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const text = async (uri: vscode.Uri): Promise<string> =>
  (await vscode.workspace.openTextDocument(uri)).getText();

const summary = (changes: ChangesSnapshot): string[] =>
  changes.files.map((file) => `${file.status}:${file.path}`);

suite('the changes of a commit (US6)', () => {
  test('lists added, modified, deleted and renamed files, and leaves out the binary (AC-38, AC-41)', async () => {
    await withRepo(changesScenario, async (context) => {
      const key = await openMap(context);
      await openChanges(context, key, 'c3');
      const changes = await context.api.getChanges();
      assert.strictEqual(changes.status, 'ready');
      assert.deepStrictEqual(summary(changes), ['M:a.txt', 'D:b.txt', 'A:c.txt', 'R:docs/new.md']);
      assert.strictEqual(changes.files[3]?.oldPath, 'docs/old.md');
      assert.ok(!summary(changes).some((entry) => entry.includes('logo.png')), 'no binary');
      assert.ok(changes.description.includes(context.repo.sha('c3').slice(0, 7)));
    });
  });

  const setDiffLocation = (value: string | undefined): Thenable<void> =>
    vscode.workspace
      .getConfiguration('gitmap')
      .update('diffLocation', value, vscode.ConfigurationTarget.Global);

  test('opens the diff in a tab of the group of the map, with no new group (AC-77)', async () => {
    await withRepo(changesScenario, async (context) => {
      const key = await openMap(context);
      const groups = vscode.window.tabGroups.all.length;
      const mapColumn = vscode.window.tabGroups.activeTabGroup.viewColumn;
      await openChanges(context, key, 'c3');
      const short = context.repo.sha('c3').slice(0, 7);
      const diff = await waitForDiff(`a.txt (${short})`);
      assert.strictEqual(diff.column, mapColumn, 'the diff is in the group of the map');
      assert.strictEqual(vscode.window.tabGroups.all.length, groups, 'no group appears');
    });
  });

  test('opens the diff of the first file in a group beside the map, which stays as it is (AC-34, AC-77)', async () => {
    await setDiffLocation('beside');
    try {
      await withRepo(changesScenario, async (context) => {
        const key = await openMap(context);
        const mapColumn = vscode.window.tabGroups.activeTabGroup.viewColumn;
        await openChanges(context, key, 'c3');
        const short = context.repo.sha('c3').slice(0, 7);
        const diff = await waitForDiff(`a.txt (${short})`);
        assert.notStrictEqual(diff.column, mapColumn, 'the diff is not in the group of the map');
        const maps = vscode.window.tabGroups.all
          .flatMap((group) => group.tabs)
          .filter((tab) => tab.label.startsWith('GitMap'));
        assert.strictEqual(maps.length, 1, 'the map is still open');
        // A second file goes to the same group: no third group appears.
        const groups = vscode.window.tabGroups.all.length;
        await context.api.openChangedFile('c.txt');
        await waitForDiff(`c.txt (${short})`);
        assert.strictEqual(vscode.window.tabGroups.all.length, groups);
      });
    } finally {
      await setDiffLocation(undefined);
    }
  });

  test('shows the version of the parent on the left and the one of the commit on the right (AC-38)', async () => {
    await withRepo(changesScenario, async (context) => {
      const key = await openMap(context);
      await openChanges(context, key, 'c3');
      const short = context.repo.sha('c3').slice(0, 7);
      const modified = await waitForDiff(`a.txt (${short})`);
      assert.strictEqual(await text(modified.input.original), 'one\n');
      assert.strictEqual(await text(modified.input.modified), 'one\ntwo\n');

      await context.api.openChangedFile('c.txt');
      const added = await waitForDiff(`c.txt (${short})`);
      assert.strictEqual(await text(added.input.original), '');
      assert.strictEqual(await text(added.input.modified), 'see\n');

      await context.api.openChangedFile('b.txt');
      const deleted = await waitForDiff(`b.txt (${short})`);
      assert.strictEqual(await text(deleted.input.original), 'bee\n');
      assert.strictEqual(await text(deleted.input.modified), '');

      await context.api.openChangedFile('docs/new.md');
      const renamed = await waitForDiff(`old.md → new.md (${short})`);
      assert.strictEqual(
        await text(renamed.input.original),
        await text(renamed.input.modified),
        'a pure rename has the same text on both sides',
      );
    });
  });

  test('the initial commit says so and lists everything as added (AC-39)', async () => {
    await withRepo(changesScenario, async (context) => {
      const key = await openMap(context);
      await openChanges(context, key, 'c1');
      const changes = await context.api.getChanges();
      assert.deepStrictEqual(summary(changes), ['A:a.txt', 'A:b.txt']);
      assert.strictEqual(changes.parentIndex, -1);
      assert.ok(
        changes.message?.includes('Initial commit') || changes.message?.includes('inicial'),
      );
      const diff = await waitForDiff(`a.txt (${context.repo.sha('c1').slice(0, 7)})`);
      assert.strictEqual(await text(diff.input.original), '');
      assert.strictEqual(await text(diff.input.modified), 'one\n');
    });
  });

  test('a merge compares with the first parent and lets pick the second (AC-40)', async () => {
    await withRepo(changesScenario, async (context) => {
      const key = await openMap(context);
      await openChanges(context, key, 'm1');
      const first = await context.api.getChanges();
      assert.strictEqual(first.parents.length, 2);
      assert.strictEqual(first.parentIndex, 0);
      assert.deepStrictEqual(summary(first), ['A:f.txt']);

      await context.api.pickParentIndex(1);
      const second = await context.api.getChanges();
      assert.strictEqual(second.parentIndex, 1);
      assert.deepStrictEqual(summary(second), ['M:a.txt']);
      assert.ok(second.description.includes(context.repo.sha('f1').slice(0, 7)));
    });
  });

  test('the diff follows the parent that is picked (AC-40)', async () => {
    await withRepo(changesScenario, async (context) => {
      const key = await openMap(context);
      await openChanges(context, key, 'm1');
      const short = context.repo.sha('m1').slice(0, 7);
      await waitForDiff(`f.txt (${short})`);
      await context.api.pickParentIndex(1);
      // The file of the diff that was open is not in the new list: the first one opens.
      const diff = await waitForDiff(`a.txt (${short})`);
      assert.strictEqual(await text(diff.input.original), 'one\ntwo\n');
      assert.strictEqual(await text(diff.input.modified), 'one\ntwo\nthree\n');
    });
  });

  test('a commit that only changes a binary has an empty list and says so (AC-42)', async () => {
    await withRepo(changesScenario, async (context) => {
      const key = await openMap(context);
      await openChanges(context, key, 'c4');
      const changes = await context.api.getChanges();
      assert.deepStrictEqual(changes.files, []);
      assert.ok(changes.message && changes.message.length > 0, 'the view explains why');
      assert.strictEqual(diffTabs().length, 0, 'no diff opens');
    });
  });

  test('the list follows the selected commit (AC-34)', async () => {
    await withRepo(changesScenario, async (context) => {
      const key = await openMap(context);
      await context.api.postFromWebview(key, {
        type: 'selectCommit',
        hash: context.repo.sha('c3'),
      });
      assert.strictEqual((await context.api.getChanges()).files.length, 4);
      await context.api.postFromWebview(key, {
        type: 'selectCommit',
        hash: context.repo.sha('c2'),
      });
      const changes = await context.api.getChanges();
      assert.strictEqual(changes.hash, context.repo.sha('c2'));
      assert.deepStrictEqual(summary(changes), ['A:docs/old.md']);
      await context.api.postFromWebview(key, { type: 'selectCommit', hash: null });
      assert.strictEqual((await context.api.getChanges()).status, 'empty');
    });
  });

  test('ignores a file that is not on the list and a commit that is not on the map', async () => {
    await withRepo(changesScenario, async (context) => {
      const key = await openMap(context);
      await openChanges(context, key, 'c3');
      await waitForDiff(`a.txt (${context.repo.sha('c3').slice(0, 7)})`);
      const before = diffTabs().length;
      await context.api.openChangedFile('../../etc/passwd');
      await context.api.openChangedFile('not-there.txt');
      await context.api.postFromWebview(key, { type: 'openChanges', hash: 'd'.repeat(40) });
      assert.strictEqual(diffTabs().length, before);
    });
  });

  test('refuses to read a version of a file of a folder that is not on the list', async () => {
    await withRepo(changesScenario, async (context) => {
      await openMap(context);
      const uri = vscode.Uri.from({
        scheme: 'gitmap-blob',
        path: '/x.txt',
        query: new URLSearchParams({ repo: '/', oid: 'a'.repeat(40) }).toString(),
      });
      await assert.rejects(async () => {
        await vscode.workspace.openTextDocument(uri);
      });
    });
  });

  test('the command opens the changes of the selected commit', async () => {
    await withRepo(changesScenario, async (context) => {
      const key = await openMap(context);
      await context.api.postFromWebview(key, {
        type: 'selectCommit',
        hash: context.repo.sha('c3'),
      });
      await vscode.commands.executeCommand('gitmap.openChanges');
      await waitForDiff(`a.txt (${context.repo.sha('c3').slice(0, 7)})`);
    });
  });
});

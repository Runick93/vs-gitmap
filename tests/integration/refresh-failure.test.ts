// US8: an update that fails keeps the last valid map and the next change tries again; a selected
// commit that disappears is reported and the diffs already open stay (research R16, FR-018).
import * as assert from 'node:assert';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { buildRepo } from '../fixtures/builder';
import { linearSpec } from '../fixtures/scenarios';
import { withRepo } from './helpers/harness';
import { endsOf, openMap, untilMap } from './helpers/maps';

const linear = () => buildRepo(linearSpec(3));

const statusesOf = (events: Array<{ message: unknown }>): string[] =>
  events.map((event) => (event.message as { status: string }).status);

suite('a refresh that fails or loses the selection (US8)', () => {
  test('a failed read keeps the last valid map, and the next change reads again (R16)', async () => {
    await withRepo(linear, async (context) => {
      const entry = await openMap(context, context.repo.dir);
      assert.strictEqual(endsOf(context, entry.key).at(-1)?.counts.commits, 3);
      const updates = (): number =>
        context.recorder
          .messages('status', 'toWebview')
          .filter((event) => (event.message as { status?: string }).status === 'updating').length;
      const before = updates();

      // The repository breaks for a moment (an interrupted operation, a sync tool...).
      const head = join(context.repo.dir, '.git', 'HEAD');
      await writeFile(head, 'this is not a reference\n');
      await context.rebaseline();
      await context.recorder.waitFor(() => updates() > before, 15_000);
      await context.recorder.waitFor(
        () => statusesOf(context.recorder.messages('status', 'toWebview')).at(-1) === 'ready',
        15_000,
      );
      // The map was not replaced by "No Data" and nothing new was drawn.
      assert.ok(
        !statusesOf(context.recorder.messages('status', 'toWebview')).includes('nodata'),
        'the last valid map must stay',
      );
      assert.strictEqual(endsOf(context, entry.key).length, 1);

      // The repository is fine again: the next change reads it again.
      await writeFile(head, 'ref: refs/heads/main\n');
      await context.repo.git('commit', '--allow-empty', '-m', 'after the repair');
      await context.rebaseline();
      await untilMap(context, entry.key, (end) => end.counts.commits === 4, 15_000);
    });
  });

  test('a selected commit that disappears is reported and its diffs stay open (R16)', async () => {
    // The map must stay visible to read the change, so the diff goes beside it (RF-51).
    const diffLocation = vscode.workspace.getConfiguration('gitmap');
    await diffLocation.update('diffLocation', 'beside', vscode.ConfigurationTarget.Global);
    try {
      await withRepo(linear, async (context) => {
        const entry = await openMap(context, context.repo.dir);
        const tip = context.repo.sha('c3');
        await context.api.postFromWebview(entry.key, { type: 'selectCommit', hash: tip });
        await context.api.postFromWebview(entry.key, { type: 'openChanges', hash: tip });
        const changes = await context.api.getChanges();
        assert.strictEqual(changes.status, 'ready');
        const file = changes.files[0];
        assert.ok(file);
        await context.api.openChangedFile(file.path);
        const diffs = (): number =>
          vscode.window.tabGroups.all
            .flatMap((group) => group.tabs)
            .filter((tab) => tab.input instanceof vscode.TabInputTextDiff).length;
        assert.strictEqual(diffs(), 1);

        // The branch goes back one commit from outside: the selected one is no longer on the map.
        await context.repo.git('update-ref', 'refs/heads/main', context.repo.sha('c2'));
        await context.rebaseline();
        await untilMap(context, entry.key, (end) => end.counts.commits === 2, 15_000);

        assert.strictEqual((await context.api.getChanges()).status, 'gone');
        assert.strictEqual(diffs(), 1);
      });
    } finally {
      await diffLocation.update('diffLocation', undefined, vscode.ConfigurationTarget.Global);
    }
  });
});

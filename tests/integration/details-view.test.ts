// The "Commit details" tab of the panel (RF-47): with `gitmap.detailsLocation` on `panel` the map
// draws no strip and the tab shows the commit that was selected; on `editor` it does not.
import * as assert from 'node:assert';
import * as vscode from 'vscode';
import type { StripCommit } from '../../src/shared/types';
import { buildRepo } from '../fixtures/builder';
import { linearSpec } from '../fixtures/scenarios';
import { withRepo, type RepoContext } from './helpers/harness';
import { openMap } from './helpers/maps';

const linear = () => buildRepo(linearSpec(3));

async function withLocation<T>(value: string | undefined, body: () => Promise<T>): Promise<T> {
  const config = vscode.workspace.getConfiguration('gitmap');
  await config.update('detailsLocation', value, vscode.ConfigurationTarget.Global);
  try {
    return await body();
  } finally {
    await config.update('detailsLocation', undefined, vscode.ConfigurationTarget.Global);
  }
}

function commitOf(context: RepoContext, mark: string): StripCommit {
  const hash = context.repo.sha(mark);
  return {
    hash,
    short: hash.slice(0, 7),
    kind: 'commit',
    branch: 'main',
    title: `title of ${mark}`,
    refs: [],
    parents: [],
  };
}

const initOf = (context: RepoContext): { detailsInPanel?: boolean } | undefined =>
  context.recorder.messages('init', 'toWebview').at(-1)?.message as
    { detailsInPanel?: boolean } | undefined;

suite('Commit details in the panel (RF-47)', () => {
  test('by default the map is told that the details are in the panel', async () => {
    await withLocation(undefined, async () => {
      await withRepo(linear, async (context) => {
        await openMap(context, context.repo.dir);
        assert.strictEqual(initOf(context)?.detailsInPanel, true);
      });
    });
  });

  test('the tab shows the selected commit and its detail, and clears with the selection', async () => {
    await withLocation('panel', async () => {
      await withRepo(linear, async (context) => {
        const entry = await openMap(context, context.repo.dir);
        const commit = commitOf(context, 'c2');
        await context.api.postFromWebview(entry.key, { type: 'selection', commit });
        assert.strictEqual(context.api.getDetails().hash, commit.hash);
        assert.strictEqual(context.api.getDetails().title, commit.title);

        await context.api.postFromWebview(entry.key, { type: 'requestDetail', hash: commit.hash });
        assert.strictEqual(context.api.getDetails().detailed, true);

        await context.api.postFromWebview(entry.key, { type: 'selection', commit: null });
        assert.strictEqual(context.api.getDetails().hash, null);
      });
    });
  });

  test('with the setting on "editor" the map keeps its strip and the tab stays empty', async () => {
    await withLocation('editor', async () => {
      await withRepo(linear, async (context) => {
        const entry = await openMap(context, context.repo.dir);
        assert.strictEqual(initOf(context)?.detailsInPanel, false);
        await context.api.postFromWebview(entry.key, {
          type: 'selection',
          commit: commitOf(context, 'c2'),
        });
        assert.strictEqual(context.api.getDetails().hash, null);
      });
    });
  });
});

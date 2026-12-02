// US2: the history shown is the real one (AC-17, AC-18, AC-26, AC-47). Every test also checks
// that the repository does not change (AC-16) through `withRepo`.
//
// AC-47 (bar, map, strip and footer present) is checked on the DOM in
// tests/unit/webview/chrome.test.ts; here the webview reports that it drew the map (`rendered`).
import * as assert from 'node:assert';
import * as vscode from 'vscode';
import {
  decodeCommits,
  type ExtensionMessage,
  type WebviewMessage,
} from '../../src/shared/protocol';
import type { OpenFolderResult } from '../../src/shared/types';
import { buildPerfRepo } from '../fixtures/perf';
import {
  detachedHead,
  developPullRequest,
  linear,
  remoteBranches,
  tags,
} from '../fixtures/scenarios';
import { withRepo, type RepoContext } from './helpers/harness';

type Snapshot = Extract<ExtensionMessage, { type: 'snapshot' }>;
type SnapshotEnd = Extract<ExtensionMessage, { type: 'snapshotEnd' }>;

interface Loaded {
  blocks: Snapshot[];
  end: SnapshotEnd;
  rendered: Extract<WebviewMessage, { type: 'rendered' }>;
  sequence: string[];
}

async function openAndWaitForMap(context: RepoContext, timeoutMs = 60_000): Promise<Loaded> {
  const result = await vscode.commands.executeCommand<OpenFolderResult>(
    'gitmap.openFolder',
    vscode.Uri.file(context.repo.dir),
  );
  assert.strictEqual(result.outcome, 'opened');
  const rendered = await context.recorder.waitFor(
    (e) => e.direction === 'fromWebview' && (e.message as { type?: string }).type === 'rendered',
    timeoutMs,
  );
  const sent = context.recorder.events
    .filter((e) => e.direction === 'toWebview')
    .map((e) => e.message as ExtensionMessage);
  const end = sent.find((m): m is SnapshotEnd => m.type === 'snapshotEnd');
  assert.ok(end, 'the extension sent snapshotEnd');
  return {
    blocks: sent.filter((m): m is Snapshot => m.type === 'snapshot'),
    end,
    rendered: rendered.message as Loaded['rendered'],
    sequence: context.recorder.events.map(
      (e) => `${e.direction === 'toWebview' ? '>' : '<'}${(e.message as { type: string }).type}`,
    ),
  };
}

function loadedCommits(loaded: Loaded) {
  return loaded.blocks.flatMap((block) => decodeCommits(block.commits));
}

suite('the history of the map (US2)', () => {
  test('graphs only the local branches (AC-17)', async () => {
    await withRepo(remoteBranches, async (context) => {
      const loaded = await openAndWaitForMap(context);
      assert.strictEqual(loaded.end.counts.branches, 1);
      assert.strictEqual(loaded.end.counts.commits, 3);
      assert.deepStrictEqual(
        loaded.end.refs.map((r) => r.name),
        ['main'],
      );
    });
  });

  test('the commits and their parents are the ones git reports', async () => {
    await withRepo(developPullRequest, async (context) => {
      const loaded = await openAndWaitForMap(context);
      const commits = loadedCommits(loaded);
      const expected = (await context.repo.git('log', '--branches', 'HEAD', '--format=%H %P'))
        .split('\n')
        .filter(Boolean)
        .map((line) => line.split(' ').filter(Boolean));
      assert.strictEqual(commits.length, expected.length);
      assert.deepStrictEqual(
        new Set(commits.map((c) => c.hash)),
        new Set(expected.map(([hash]) => hash)),
      );
      for (const [hash, ...parents] of expected) {
        const commit = commits.find((c) => c.hash === hash);
        assert.ok(commit, `commit ${hash} is on the map`);
        assert.deepStrictEqual(
          commit.parents.map((index) => commits[index]?.hash),
          parents,
          `parents of ${hash}`,
        );
      }
      // Older to the left: every parent has a smaller x than its child.
      for (const commit of commits) {
        for (const parent of commit.parents) {
          assert.ok((commits[parent]?.x ?? Infinity) < commit.x);
        }
      }
    });
  });

  test('sends init, loading, the blocks, the end and ready in order', async () => {
    await withRepo(linear, async (context) => {
      const loaded = await openAndWaitForMap(context);
      const wanted = ['>init', '>status', '>snapshot', '>snapshotEnd', '>status'];
      const filtered = loaded.sequence.filter((s) => wanted.includes(s));
      assert.deepStrictEqual(filtered, wanted);
      assert.ok(loaded.sequence.indexOf('<ready') < loaded.sequence.indexOf('>init'));
      assert.ok(loaded.sequence.indexOf('>snapshotEnd') < loaded.sequence.indexOf('<rendered'));
      const statuses = context.recorder
        .messages('status', 'toWebview')
        .map((e) => (e.message as { status: string }).status);
      assert.deepStrictEqual(statuses, ['loading', 'ready']);
    });
  });

  test('the webview reports the first draw with the number of commits (AC-47)', async () => {
    await withRepo(
      () => linear(7),
      async (context) => {
        const loaded = await openAndWaitForMap(context);
        assert.strictEqual(loaded.rendered.commits, 7);
        assert.ok(loaded.rendered.ms >= 0);
      },
    );
  });

  test('marks a detached HEAD and labels the branches and tags (AC-26)', async () => {
    await withRepo(detachedHead, async (context) => {
      const loaded = await openAndWaitForMap(context);
      assert.strictEqual(loaded.end.head?.detached, true);
      assert.strictEqual(loaded.end.head?.target, context.repo.sha('c3'));
      assert.ok(
        loaded.end.refs.some((r) => r.kind === 'head' && r.target === context.repo.sha('c3')),
      );
      assert.ok(loaded.end.refs.some((r) => r.kind === 'branch' && r.name === 'main'));
    });
    await withRepo(tags, async (context) => {
      const loaded = await openAndWaitForMap(context);
      const byName = new Map(loaded.end.refs.map((r) => [r.name, r]));
      assert.strictEqual(byName.get('v0.1')?.target, context.repo.sha('c1'));
      // An annotated tag points to the commit, not to the tag object.
      assert.strictEqual(byName.get('v1.0')?.target, context.repo.sha('c3'));
      assert.strictEqual(byName.get('v2.0-rc')?.target, context.repo.sha('c4'));
      assert.strictEqual(byName.get('main')?.isHead, true);
      assert.strictEqual(loaded.end.head?.branch, 'main');
    });
  });

  test('loads a history of more than 10,000 commits without a fixed limit (AC-18)', async function () {
    this.timeout(240_000);
    await withRepo(
      () => buildPerfRepo({ commits: 10_500 }),
      async (context) => {
        const loaded = await openAndWaitForMap(context, 180_000);
        assert.strictEqual(loaded.end.counts.commits, 10_500);
        assert.strictEqual(
          loaded.blocks.reduce((sum, block) => sum + block.commits.hash.length, 0),
          10_500,
        );
        assert.ok(loaded.blocks.every((block) => block.commits.hash.length <= 5000));
        assert.strictEqual(loaded.rendered.commits, 10_500);
      },
    );
  });
});

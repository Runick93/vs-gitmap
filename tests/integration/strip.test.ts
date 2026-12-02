// US5: the strip of the selected commit (AC-35, AC-36, AC-50, AC-62). The webview is played by
// the test: it sends the messages the real one sends and reads what the extension answers. Every
// test also checks that the repository does not change (AC-16) through `withRepo`.
import * as assert from 'node:assert';
import * as vscode from 'vscode';
import {
  decodeCommits,
  type ExtensionMessage,
  type WebviewMessage,
} from '../../src/shared/protocol';
import type { OpenFolderResult } from '../../src/shared/types';
import { stripScenario } from '../fixtures/scenarios';
import { closeAllEditors, withRepo, type RepoContext } from './helpers/harness';

type Detail = Extract<ExtensionMessage, { type: 'commitDetail' }>;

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

/** Plays the webview: sends `message` and waits for the detail it asks for, if it asks. */
async function requestDetail(context: RepoContext, key: string, hash: string): Promise<Detail> {
  const before = context.recorder.messages('commitDetail', 'toWebview').length;
  await context.api.postFromWebview(key, { type: 'requestDetail', hash } satisfies WebviewMessage);
  const event = await context.recorder.waitFor(
    (e) =>
      e.direction === 'toWebview' &&
      (e.message as { type?: string }).type === 'commitDetail' &&
      context.recorder.messages('commitDetail', 'toWebview').indexOf(e) >= before,
  );
  return event.message as Detail;
}

suite('the strip of the selected commit (US5)', () => {
  test('reads the detail of a commit: author, date, bullets, co-author, parent (AC-35, AC-37)', async () => {
    await withRepo(stripScenario, async (context) => {
      const key = await openMap(context);
      const answer = await requestDetail(context, key, context.repo.sha('c2'));
      assert.strictEqual(answer.hash, context.repo.sha('c2'));
      assert.strictEqual(answer.error, undefined);
      const detail = answer.detail;
      assert.ok(detail, 'the answer has the detail');
      assert.strictEqual(detail.authorName, 'Ada Lovelace');
      assert.strictEqual(detail.authorEmail, 'ada@example.com');
      // The date of the committer, as the fixture wrote it (2 hours after the base time).
      assert.strictEqual(detail.committerTime, 1_700_000_000 + 2 * 3600);
      assert.deepStrictEqual(detail.bulletLines, ['- validates the email', '* shows the errors']);
      assert.deepStrictEqual(detail.coAuthors, ['Grace Hopper <grace@example.com>']);
      assert.ok(!/co-authored-by/i.test(detail.message), 'the co-author is not in the message');
      assert.ok(detail.message.startsWith('Add login form'));
      assert.deepStrictEqual(detail.parents, [
        { short: context.repo.sha('c1').slice(0, 7), available: true },
      ]);
    });
  });

  test('a tag shows on the commit it points to (AC-35)', async () => {
    await withRepo(stripScenario, async (context) => {
      await openMap(context);
      const end = context.recorder.messages('snapshotEnd', 'toWebview')[0]?.message as Extract<
        ExtensionMessage,
        { type: 'snapshotEnd' }
      >;
      const tag = end.refs.find((ref) => ref.kind === 'tag' && ref.name === 'v1.0');
      assert.strictEqual(tag?.target, context.repo.sha('c2'));
    });
  });

  test('the detail of a merge lists both parents', async () => {
    await withRepo(stripScenario, async (context) => {
      const key = await openMap(context);
      const answer = await requestDetail(context, key, context.repo.sha('m1'));
      assert.deepStrictEqual(
        answer.detail?.parents.map((parent) => parent.short),
        [context.repo.sha('c2').slice(0, 7), context.repo.sha('u1').slice(0, 7)],
      );
    });
  });

  test('the initial commit has no parent (AC-35)', async () => {
    await withRepo(stripScenario, async (context) => {
      const key = await openMap(context);
      const answer = await requestDetail(context, key, context.repo.sha('c1'));
      assert.deepStrictEqual(answer.detail?.parents, []);
    });
  });

  test('a commit of a line without a branch has no branch to show (AC-50)', async () => {
    await withRepo(stripScenario, async (context) => {
      await openMap(context);
      const blocks = context.recorder
        .messages('snapshot', 'toWebview')
        .map((e) => (e.message as Extract<ExtensionMessage, { type: 'snapshot' }>).commits);
      const end = context.recorder.messages('snapshotEnd', 'toWebview')[0]?.message as Extract<
        ExtensionMessage,
        { type: 'snapshotEnd' }
      >;
      const commits = blocks.flatMap((columns) => decodeCommits(columns));
      const lineOf = (mark: string): { branch: string | null } | undefined => {
        const commit = commits.find((c) => c.hash === context.repo.sha(mark));
        return end.lines.find((line) => line.id === commit?.lineId);
      };
      assert.strictEqual(lineOf('c2')?.branch, 'main');
      assert.strictEqual(lineOf('u1')?.branch, null);
    });
  });

  test('copies the full hash to the clipboard (AC-36)', async () => {
    await withRepo(stripScenario, async (context) => {
      const key = await openMap(context);
      await vscode.env.clipboard.writeText('before');
      await context.api.postFromWebview(key, { type: 'copyHash', hash: context.repo.sha('c2') });
      await waitUntil(
        async () => (await vscode.env.clipboard.readText()) === context.repo.sha('c2'),
      );
    });
  });

  test('does not copy a hash that is not on the map', async () => {
    await withRepo(stripScenario, async (context) => {
      const key = await openMap(context);
      await vscode.env.clipboard.writeText('before');
      await context.api.postFromWebview(key, { type: 'copyHash', hash: 'a'.repeat(40) });
      await new Promise((resolve) => setTimeout(resolve, 300));
      assert.strictEqual(await vscode.env.clipboard.readText(), 'before');
    });
  });

  test('warns in the strip when the detail cannot be read (AC-36)', async () => {
    await withRepo(stripScenario, async (context) => {
      const key = await openMap(context);
      // A hash that is not on the map is never given to git: the answer is an error.
      const answer = await requestDetail(context, key, 'b'.repeat(40));
      assert.strictEqual(answer.detail, undefined);
      assert.ok(answer.error && answer.error.length > 0, 'the answer says why');
      assert.ok(!answer.error.includes(context.repo.dir), 'the message shows no path');
    });
  });

  test('a selection of a hash that is not on the map is ignored', async () => {
    await withRepo(stripScenario, async (context) => {
      const key = await openMap(context);
      await context.api.postFromWebview(key, { type: 'selectCommit', hash: 'c'.repeat(40) });
      await context.api.postFromWebview(key, { type: 'selectCommit', hash: null });
      // The map is still alive and answers.
      const answer = await requestDetail(context, key, context.repo.sha('c1'));
      assert.ok(answer.detail);
    });
  });

  test('remembers the height of the strip between windows (AC-62)', async () => {
    await withRepo(stripScenario, async (context) => {
      const key = await openMap(context);
      const first = context.recorder.messages('init', 'toWebview')[0]?.message as Extract<
        ExtensionMessage,
        { type: 'init' }
      >;
      assert.strictEqual(first.stripHeight, 240, 'it starts at 240');

      await context.api.postFromWebview(key, { type: 'setStripHeight', height: 310 });
      // A new window: the map is closed and opened again.
      await closeAllEditors();
      await openMap(context);
      const inits = context.recorder.messages('init', 'toWebview');
      const reopened = inits[inits.length - 1]?.message as Extract<
        ExtensionMessage,
        { type: 'init' }
      >;
      assert.strictEqual(reopened.stripHeight, 310);
    });
  });

  test('never saves a height below the minimum', async () => {
    await withRepo(stripScenario, async (context) => {
      const key = await openMap(context);
      await context.api.postFromWebview(key, { type: 'setStripHeight', height: 40 });
      await closeAllEditors();
      await openMap(context);
      const inits = context.recorder.messages('init', 'toWebview');
      const reopened = inits[inits.length - 1]?.message as Extract<
        ExtensionMessage,
        { type: 'init' }
      >;
      assert.strictEqual(reopened.stripHeight, 210);
    });
  });
});

async function waitUntil(check: () => Promise<boolean>, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('the condition did not hold in time');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

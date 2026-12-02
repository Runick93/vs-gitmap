// Helpers of the tests that follow a map while the repository changes (US8).
import * as assert from 'node:assert';
import * as vscode from 'vscode';
import type { ExtensionMessage } from '../../../src/shared/protocol';
import type { OpenFolderResult, RepoEntry } from '../../../src/shared/types';
import { repoKey } from '../../../src/repos/path-key';
import type { RepoContext, Recorder } from './harness';

type End = Extract<ExtensionMessage, { type: 'snapshotEnd' }>;
interface Seen {
  recorder: Recorder;
}

/** Opens the map of the repository and waits until it is drawn. */
export async function openMap(
  context: Seen & { api: RepoContext['api'] },
  dir: string,
): Promise<RepoEntry> {
  const before = context.recorder.messages('rendered', 'fromWebview').length;
  const result = await vscode.commands.executeCommand<OpenFolderResult>(
    'gitmap.openFolder',
    vscode.Uri.file(dir),
  );
  assert.ok(result.outcome === 'opened' || result.outcome === 'focused');
  if (result.outcome === 'opened') {
    await context.recorder.waitFor(
      () => context.recorder.messages('rendered', 'fromWebview').length > before,
      60_000,
    );
  }
  const key = await repoKey(dir);
  const entry = (await context.api.getRepositories()).find((item) => item.key === key);
  assert.ok(entry);
  return entry;
}

export const endsOf = (context: Seen, key: string): End[] =>
  context.recorder
    .messages('snapshotEnd', 'toWebview')
    .filter((event) => event.repoKey === key)
    .map((event) => event.message as End);

/** Resolves with the milliseconds until a map of `key` that satisfies `wanted` arrives. */
export async function untilMap(
  context: Seen,
  key: string,
  wanted: (end: End) => boolean,
  timeoutMs = 10_000,
): Promise<number> {
  const start = Date.now();
  await context.recorder.waitFor(
    (event) =>
      event.repoKey === key &&
      event.direction === 'toWebview' &&
      (event.message as { type?: string }).type === 'snapshotEnd' &&
      wanted(event.message as End),
    timeoutMs,
  );
  return Date.now() - start;
}

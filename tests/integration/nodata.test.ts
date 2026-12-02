// US1: "No Data" states (AC-07, AC-08, AC-09, AC-71). The map opens, says why there is no data
// and the extension keeps working.
import * as assert from 'node:assert';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as vscode from 'vscode';
import type { OpenFolderResult } from '../../src/shared/types';
import { corrupt, empty, linear } from '../fixtures/scenarios';
import { openTabLabels, withRepo, type RepoContext } from './helpers/harness';

async function openAndGetStatus(context: RepoContext): Promise<Record<string, unknown>> {
  const result = await vscode.commands.executeCommand<OpenFolderResult>(
    'gitmap.openFolder',
    vscode.Uri.file(context.repo.dir),
  );
  assert.strictEqual(result.outcome, 'opened');
  const event = await context.recorder.waitFor((e) => {
    const m = e.message as { type?: string; status?: string };
    return e.direction === 'toWebview' && m.type === 'status' && m.status !== 'loading';
  });
  return event.message as Record<string, unknown>;
}

async function withGitPath<T>(value: string, body: () => Promise<T>): Promise<T> {
  const config = vscode.workspace.getConfiguration('gitmap');
  await config.update('gitPath', value, vscode.ConfigurationTarget.Global);
  try {
    return await body();
  } finally {
    await config.update('gitPath', undefined, vscode.ConfigurationTarget.Global);
  }
}

suite('"No Data" states (US1)', () => {
  test('a repository without commits shows "No Data" (AC-07)', async () => {
    await withRepo(empty, async (context) => {
      const status = await openAndGetStatus(context);
      assert.strictEqual(status.status, 'nodata');
      assert.strictEqual(status.reason, 'empty');
      assert.ok(openTabLabels().includes('GitMap · repo'));
    });
  });

  test('a damaged repository shows "No Data" with a reason and the extension keeps working (AC-08)', async () => {
    await withRepo(corrupt, async (context) => {
      const status = await openAndGetStatus(context);
      assert.strictEqual(status.status, 'nodata');
      assert.strictEqual(status.reason, 'corrupt');
      assert.strictEqual((await context.api.getRepositories()).length, 1);
    });
  });

  test('a git that cannot be found shows "No Data" (AC-09)', async () => {
    await withRepo(linear, async (context) => {
      const missing = join(tmpdir(), 'gitmap-no-such-git', 'git');
      await withGitPath(missing, async () => {
        const status = await openAndGetStatus(context);
        assert.strictEqual(status.status, 'nodata');
        assert.strictEqual(status.reason, 'gitNotFound');
      });
    });
  });

  test('a git older than 2.30 shows the required and the installed versions (AC-71)', async function () {
    // A POSIX script stands in for the old git; Windows cannot spawn scripts without a shell.
    // The same logic runs everywhere in tests/unit/map/commit-service.test.ts.
    if (process.platform === 'win32') this.skip();
    const dir = await mkdtemp(join(tmpdir(), 'gitmap-oldgit-'));
    const script = join(dir, 'git');
    await writeFile(script, '#!/bin/sh\necho "git version 2.20.1"\n');
    await chmod(script, 0o755);
    try {
      await withRepo(linear, async (context) => {
        await withGitPath(script, async () => {
          const status = await openAndGetStatus(context);
          assert.strictEqual(status.status, 'nodata');
          assert.strictEqual(status.reason, 'gitTooOld');
          assert.deepStrictEqual(status.detail, { required: '2.30', installed: '2.20.1' });
        });
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test('a valid repository reports ready', async () => {
    await withRepo(linear, async (context) => {
      const status = await openAndGetStatus(context);
      assert.strictEqual(status.status, 'ready');
    });
  });
});

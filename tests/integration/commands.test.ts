// US10: the commands of the palette, "Open map here" and the setting of the git path (AC-66,
// AC-67, FR-045, FR-046).
import * as assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as vscode from 'vscode';
import type { OpenFolderResult } from '../../src/shared/types';
import { buildRepo } from '../fixtures/builder';
import { linearSpec } from '../fixtures/scenarios';
import { withRepo, type RepoContext } from './helpers/harness';
import { openMap } from './helpers/maps';

const linear = () => buildRepo(linearSpec(3));

const COMMANDS = [
  'gitmap.openFolder',
  'gitmap.openMap',
  'gitmap.openMapHere',
  'gitmap.openMapFromScm',
  'gitmap.refresh',
  'gitmap.fitView',
  'gitmap.resetView',
  'gitmap.findCommit',
  'gitmap.openChanges',
  'gitmap.copyHash',
  'gitmap.closeAllMaps',
];

async function withGitPath<T>(value: string, body: () => Promise<T>): Promise<T> {
  const config = vscode.workspace.getConfiguration('gitmap');
  await config.update('gitPath', value, vscode.ConfigurationTarget.Global);
  try {
    return await body();
  } finally {
    await config.update('gitPath', undefined, vscode.ConfigurationTarget.Global);
  }
}

const lastStatus = (context: RepoContext): string | undefined =>
  context.recorder
    .messages('status', 'toWebview')
    .map((event) => (event.message as { status: string }).status)
    .filter((status) => status !== 'loading')
    .at(-1);

suite('commands and settings (US10)', () => {
  test('every command of the palette exists (AC-66)', async () => {
    await withRepo(linear, async () => {
      const registered = new Set(await vscode.commands.getCommands(true));
      for (const id of COMMANDS) assert.ok(registered.has(id), `${id} is not registered`);
    });
  });

  test('"Open map here" on a folder with .git opens its map and lists it (AC-66)', async () => {
    await withRepo(linear, async (context) => {
      const before = context.recorder.messages('rendered', 'fromWebview').length;
      const result = await vscode.commands.executeCommand<OpenFolderResult>(
        'gitmap.openMapHere',
        vscode.Uri.file(context.repo.dir),
      );
      assert.strictEqual(result.outcome, 'opened');
      await context.recorder.waitFor(
        () => context.recorder.messages('rendered', 'fromWebview').length > before,
        60_000,
      );
      assert.strictEqual((await context.api.getRepositories()).length, 1);
    });
  });

  test('"Open map here" on a folder that is not a repository is rejected (FR-004)', async () => {
    await withRepo(linear, async () => {
      const folder = await mkdtemp(join(tmpdir(), 'gitmap-plain-'));
      const result = await vscode.commands.executeCommand<OpenFolderResult>(
        'gitmap.openMapHere',
        vscode.Uri.file(folder),
      );
      assert.strictEqual(result.outcome, 'rejected');
    });
  });

  test('"Open map" of Source Control opens the map of the repository it was run on (FR-045)', async () => {
    await withRepo(linear, async (context) => {
      const before = context.recorder.messages('rendered', 'fromWebview').length;
      // What VS Code passes to a command of `scm/title`: the source control with its root.
      await vscode.commands.executeCommand('gitmap.openMapFromScm', {
        rootUri: vscode.Uri.file(context.repo.dir),
      });
      await context.recorder.waitFor(
        () => context.recorder.messages('rendered', 'fromWebview').length > before,
        60_000,
      );
      assert.strictEqual(context.api.getOpenMaps().length, 1);
    });
  });

  test('"Open map" opens the map of an entry of the list (FR-045)', async () => {
    await withRepo(linear, async (context) => {
      const entry = await openMap(context, context.repo.dir);
      await vscode.commands.executeCommand('gitmap.closeAllMaps');
      assert.deepStrictEqual(context.api.getOpenMaps(), []);
      await vscode.commands.executeCommand('gitmap.openMap', entry);
      assert.deepStrictEqual(context.api.getOpenMaps(), [entry.key]);
    });
  });

  test('"Copy hash" copies the hash of the selected commit (FR-045)', async () => {
    await withRepo(linear, async (context) => {
      const entry = await openMap(context, context.repo.dir);
      const hash = context.repo.sha('c2');
      await vscode.env.clipboard.writeText('');
      await context.api.postFromWebview(entry.key, { type: 'selectCommit', hash });
      await vscode.commands.executeCommand('gitmap.copyHash');
      assert.strictEqual(await vscode.env.clipboard.readText(), hash);
    });
  });

  test('a valid gitmap.gitPath is the git that reads the repository (AC-67)', async () => {
    await withRepo(linear, async (context) => {
      const git = execFileSync(process.platform === 'win32' ? 'where' : 'which', ['git'], {
        encoding: 'utf8',
      })
        .split(/\r?\n/)[0]
        ?.trim();
      assert.ok(git);
      await withGitPath(git, async () => {
        await openMap(context, context.repo.dir);
        assert.strictEqual(lastStatus(context), 'ready');
      });
    });
  });

  test('a gitmap.gitPath that does not exist shows the warning of "git not found" (AC-67)', async () => {
    await withRepo(linear, async (context) => {
      const missing = join(tmpdir(), 'gitmap-no-such-git', 'git');
      await withGitPath(missing, async () => {
        const before = context.recorder.messages('rendered', 'fromWebview').length;
        void before;
        await vscode.commands.executeCommand(
          'gitmap.openFolder',
          vscode.Uri.file(context.repo.dir),
        );
        const event = await context.recorder.waitFor((e) => {
          const m = e.message as { type?: string; status?: string };
          return e.direction === 'toWebview' && m.type === 'status' && m.status === 'nodata';
        });
        assert.strictEqual((event.message as { reason?: string }).reason, 'gitNotFound');
      });
    });
  });
});

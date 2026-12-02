// Integration harness: opens test repositories in the workspace, waits for map messages, reads
// the open tabs and ALWAYS verifies the read-only snapshot at the end (AC-16, principle I).
// Runs inside VS Code (test-electron), so it may import `vscode`.
import * as vscode from 'vscode';
import type { GitMapTestApi, TestMessageEvent } from '../../../src/shared/types';
import type { FixtureRepo } from '../../fixtures/builder';
import { assertUnchanged, takeSnapshot } from './readonly';

export const EXTENSION_ID = 'gitmap.gitmap';

/** Activates the extension and returns its test API (only available under `ExtensionMode.Test`). */
export async function getApi(): Promise<GitMapTestApi> {
  const extension = vscode.extensions.getExtension<GitMapTestApi | undefined>(EXTENSION_ID);
  if (!extension) throw new Error(`extension ${EXTENSION_ID} not found`);
  const api = await extension.activate();
  if (!api) throw new Error('the extension did not expose its test API (not in test mode?)');
  return api;
}

/** Records every map message (both directions) so a test can wait for one that already arrived. */
export class Recorder {
  readonly events: TestMessageEvent[] = [];
  private readonly subscription: { dispose(): void };
  private readonly waiters = new Set<() => void>();

  constructor(api: GitMapTestApi) {
    this.subscription = api.onMessage((event) => {
      this.events.push(event);
      for (const wake of [...this.waiters]) wake();
    });
  }

  /** Messages of a given type and direction. */
  messages(type: string, direction?: TestMessageEvent['direction']): TestMessageEvent[] {
    return this.events.filter(
      (event) =>
        (direction === undefined || event.direction === direction) &&
        (event.message as { type?: unknown } | null)?.type === type,
    );
  }

  /** Resolves with the first recorded or future event that matches. */
  waitFor(
    predicate: (event: TestMessageEvent) => boolean,
    timeoutMs = 15_000,
  ): Promise<TestMessageEvent> {
    return new Promise((resolve, reject) => {
      const check = (): boolean => {
        const found = this.events.find(predicate);
        if (!found) return false;
        cleanup();
        resolve(found);
        return true;
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(`timed out after ${timeoutMs} ms waiting for a map message`));
      }, timeoutMs);
      const cleanup = (): void => {
        clearTimeout(timer);
        this.waiters.delete(check);
      };
      if (!check()) this.waiters.add(check);
    });
  }

  waitForMessage(
    type: string,
    direction?: TestMessageEvent['direction'],
    timeoutMs?: number,
  ): Promise<TestMessageEvent> {
    return this.waitFor(
      (event) =>
        (direction === undefined || event.direction === direction) &&
        (event.message as { type?: unknown } | null)?.type === type,
      timeoutMs,
    );
  }

  dispose(): void {
    this.subscription.dispose();
    this.waiters.clear();
  }
}

/** Labels of every open editor tab, in every group. */
export function openTabLabels(): string[] {
  return vscode.window.tabGroups.all.flatMap((group) => group.tabs.map((tab) => tab.label));
}

/** Resolves once a tab with this label is open (the tab list updates asynchronously). */
export async function waitForTab(label: string, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!openTabLabels().includes(label)) {
    if (Date.now() > deadline) {
      throw new Error(
        `no tab labelled ${JSON.stringify(label)}; open: ${openTabLabels().join(', ')}`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

export async function closeAllEditors(): Promise<void> {
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
}

const addedFolders: vscode.Uri[] = [];

/** Adds a folder to the workspace (after the folder the test instance started with). */
export async function addToWorkspace(dir: string): Promise<void> {
  const uri = vscode.Uri.file(dir);
  const changed = new Promise<void>((resolve) => {
    const subscription = vscode.workspace.onDidChangeWorkspaceFolders(() => {
      subscription.dispose();
      resolve();
    });
  });
  const index = vscode.workspace.workspaceFolders?.length ?? 0;
  if (!vscode.workspace.updateWorkspaceFolders(index, 0, { uri })) {
    throw new Error(`could not add ${dir} to the workspace`);
  }
  await changed;
  addedFolders.push(uri);
}

async function removeAddedFolders(): Promise<void> {
  while (addedFolders.length > 0) {
    const uri = addedFolders.pop() as vscode.Uri;
    const index = vscode.workspace.workspaceFolders?.findIndex((f) => f.uri.fsPath === uri.fsPath);
    if (index === undefined || index < 0) continue;
    const changed = new Promise<void>((resolve) => {
      const subscription = vscode.workspace.onDidChangeWorkspaceFolders(() => {
        subscription.dispose();
        resolve();
      });
    });
    vscode.workspace.updateWorkspaceFolders(index, 1);
    await changed;
  }
}

export interface RepoContext {
  repo: FixtureRepo;
  api: GitMapTestApi;
  recorder: Recorder;
  /**
   * For a test that changes the repository itself (a commit "from a terminal"): takes the
   * snapshot of `.git` and the working tree again, so that the final check (AC-16) still catches
   * anything the extension writes after that point.
   */
  rebaseline(): Promise<void>;
}

/**
 * Builds a repository, runs the test and then ALWAYS compares the snapshot of `.git` and the
 * working tree taken before and after (AC-16). A change fails the test even if the body passed.
 */
export async function withRepo<T>(
  build: () => Promise<FixtureRepo>,
  body: (context: RepoContext) => Promise<T>,
): Promise<T> {
  const repo = await build();
  const api = await getApi();
  const recorder = new Recorder(api);
  let before = await takeSnapshot(repo.dir);
  let failure: unknown;
  let result: T | undefined;
  try {
    result = await body({
      repo,
      api,
      recorder,
      rebaseline: async () => {
        before = await takeSnapshot(repo.dir);
      },
    });
  } catch (error) {
    failure = error;
  }
  try {
    await api.resetState();
    await closeAllEditors();
    await removeAddedFolders();
    recorder.dispose();
    const after = await takeSnapshot(repo.dir);
    if (failure === undefined) assertUnchanged(before, after);
  } catch (error) {
    failure ??= error;
  } finally {
    await repo.dispose();
  }
  if (failure !== undefined) throw failure;
  return result as T;
}

export interface ReposContext {
  repos: FixtureRepo[];
  api: GitMapTestApi;
  /** Sees the messages of every map. */
  recorder: Recorder;
  /** `rebaseline` of the repository number `index`. */
  rebaseline(index: number): Promise<void>;
}

/**
 * `withRepo` for several repositories at once: each one is checked for changes (AC-16) when the
 * body ends, and the recorder sees the messages of all the maps.
 */
export async function withRepos<T>(
  builds: ReadonlyArray<() => Promise<FixtureRepo>>,
  body: (context: ReposContext) => Promise<T>,
): Promise<T> {
  const repos: FixtureRepo[] = [];
  const rebaselines: Array<() => Promise<void>> = [];
  const run = (index: number): Promise<T> => {
    const build = builds[index];
    if (!build) throw new Error('withRepos needs at least one repository');
    return withRepo(build, async (context) => {
      repos.push(context.repo);
      rebaselines.push(context.rebaseline);
      if (index + 1 < builds.length) return run(index + 1);
      return body({
        repos,
        api: context.api,
        recorder: context.recorder,
        rebaseline: (i) => rebaselines[i]?.() ?? Promise.resolve(),
      });
    });
  };
  return run(0);
}

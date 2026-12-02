// Loading of a repository for its map: the state of the map (ready or "No Data" with its
// reason) and the worker thread that reads the history and lays it out. Must not import `vscode`.
import { existsSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import type { WorkerRequest, WorkerResponse } from '../graph/messages';
import type { SnapshotEndMessage, SnapshotMessage } from '../shared/protocol';
import { hasLocalBranches, readRefFormat, readRepoLayout, type RunFn } from '../git/refs';
import { runGit } from '../git/runner';
import { checkGitVersion, readGitVersion, type GitVersion } from '../git/version';
import type { RefFormat } from '../shared/types';
import { noDataFromError, noDataFromVersion, type NoData } from './nodata';

export type RepoCheck =
  { status: 'ready'; refFormat: RefFormat; version: GitVersion } | ({ status: 'nodata' } & NoData);

export interface CheckOptions {
  /** Repository folder. */
  cwd: string;
  /** Executable of git, already located. */
  gitPath: string;
  run?: RunFn;
  folderExists?: (path: string) => boolean;
}

/**
 * Decides whether the map of `cwd` can be shown: the folder exists, `git` is found and recent
 * enough, the repository is readable and has at least one commit. Never throws.
 */
export async function checkRepository(options: CheckOptions): Promise<RepoCheck> {
  const run = options.run ?? runGit;
  const git = { cwd: options.cwd, gitPath: options.gitPath };

  if (!(options.folderExists ?? existsSync)(options.cwd)) {
    return { status: 'nodata', reason: 'missing' };
  }

  let version: GitVersion | null;
  try {
    version = await readGitVersion(git, run);
  } catch (error) {
    return { status: 'nodata', ...noDataFromError(error) };
  }
  if (!version) return { status: 'nodata', reason: 'gitNotFound' };
  const tooOld = noDataFromVersion(checkGitVersion(version));
  if (tooOld) return { status: 'nodata', ...tooOld };

  try {
    await readRepoLayout(git, run);
    const refFormat = await readRefFormat(version, git, run);
    try {
      await run(['log', '-1', '--format=%H', 'HEAD'], git);
    } catch (error) {
      const noData = noDataFromError(error);
      // HEAD may point to a branch that does not exist yet while other branches do.
      if (noData.reason !== 'empty' || !(await hasLocalBranches(git, run))) {
        return { status: 'nodata', ...noData };
      }
    }
    return { status: 'ready', refFormat, version };
  } catch (error) {
    return { status: 'nodata', ...noDataFromError(error) };
  }
}

export interface LoadHandlers {
  onBlock(message: SnapshotMessage): void;
  onEnd(message: SnapshotEndMessage): void;
}

export type LoadResult = { ok: true } | { ok: false; noData: NoData };

interface PendingLoad extends LoadHandlers {
  resolve(result: LoadResult): void;
}

/**
 * Runs the reading of the history and the layout in a worker thread, shared by every map, so
 * that none of it blocks the extension host. One worker serves many loads at once.
 */
export class GraphClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, PendingLoad>();

  constructor(private readonly workerFile: string) {}

  /** Resolves when the whole snapshot was delivered through `handlers`, or with the reason it failed. */
  load(
    request: { cwd: string; gitPath: string; recenterOnHead?: boolean },
    handlers: LoadHandlers,
    signal?: AbortSignal,
  ): Promise<LoadResult> {
    const worker = this.ensureWorker();
    const id = this.nextId++;
    return new Promise<LoadResult>((resolve) => {
      this.pending.set(id, { ...handlers, resolve });
      signal?.addEventListener(
        'abort',
        () => {
          if (this.pending.delete(id)) {
            worker.postMessage({ type: 'cancel', id } satisfies WorkerRequest);
            resolve({ ok: false, noData: { reason: 'corrupt' } });
          }
        },
        { once: true },
      );
      worker.postMessage({
        type: 'load',
        id,
        cwd: request.cwd,
        gitPath: request.gitPath,
        recenterOnHead: request.recenterOnHead ?? false,
      } satisfies WorkerRequest);
    });
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(this.workerFile);
    worker.on('message', (response: WorkerResponse) => this.onMessage(response));
    // A worker that dies takes its loads with it; the next load starts a new one.
    const failAll = (): void => {
      if (this.worker === worker) this.worker = null;
      for (const [id, load] of [...this.pending]) {
        this.pending.delete(id);
        load.resolve({ ok: false, noData: { reason: 'corrupt' } });
      }
    };
    worker.on('error', failAll);
    worker.on('exit', failAll);
    this.worker = worker;
    return worker;
  }

  private onMessage(response: WorkerResponse): void {
    const load = this.pending.get(response.id);
    if (!load) return;
    switch (response.type) {
      case 'block':
        load.onBlock(response.message);
        break;
      case 'end':
        this.pending.delete(response.id);
        load.onEnd(response.message);
        load.resolve({ ok: true });
        break;
      case 'error':
        this.pending.delete(response.id);
        load.resolve({ ok: false, noData: response.noData });
        break;
    }
  }

  dispose(): void {
    const worker = this.worker;
    this.worker = null;
    for (const load of this.pending.values()) {
      load.resolve({ ok: false, noData: { reason: 'corrupt' } });
    }
    this.pending.clear();
    void worker?.terminate();
  }
}

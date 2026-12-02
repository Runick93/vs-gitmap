// Watches what changes the history of a repository: `HEAD`, `refs/`, `packed-refs`, the
// `reftable/` folder and, for worktrees, `worktrees/*/HEAD`, in the real git folder and in the
// common one (FR-018, research R9). Only reads: it never touches the repository.
import { resolve } from 'node:path';
import * as vscode from 'vscode';
import type { RepoLayout } from '../git/refs';
import { createDebouncer, waitUntilUnlocked } from './debounce';

/** What counts as a change of the history, relative to a git folder. */
export const WATCHED_PATTERN = '{HEAD,packed-refs,refs/**,reftable/**,worktrees/*/HEAD}';
export const QUIET_MS = 250;
export const MAX_WAIT_MS = 600;
/** A lock file that does not go away does not hold the reading for longer than this. */
export const LOCK_CAP_MS = 1500;
const LOCK_POLL_MS = 25;

const isLockFile = (path: string): boolean => path.endsWith('.lock');

/**
 * Calls `onChange` once per burst of changes in the references of the repository, 250 ms after
 * the last one (600 ms at the most) and once no `.lock` file is left.
 */
export function watchRefs(
  cwd: string,
  layout: RepoLayout,
  onChange: () => void,
  onError?: (error: unknown) => void,
): vscode.Disposable {
  const locks = new Set<string>();
  let disposed = false;

  const debouncer = createDebouncer(
    () => {
      void waitUntilUnlocked(() => Promise.resolve(locks.size > 0), {
        pollMs: LOCK_POLL_MS,
        capMs: LOCK_CAP_MS,
      })
        .then(() => {
          if (!disposed) onChange();
        })
        .catch((error: unknown) => onError?.(error));
    },
    { quietMs: QUIET_MS, maxWaitMs: MAX_WAIT_MS },
  );

  const handle = (uri: vscode.Uri, kind: 'create' | 'change' | 'delete'): void => {
    if (isLockFile(uri.fsPath)) {
      // A lock is noise, but while it exists an operation is still running.
      if (kind === 'delete') locks.delete(uri.fsPath);
      else locks.add(uri.fsPath);
      if (kind === 'delete') debouncer.trigger();
      return;
    }
    debouncer.trigger();
  };

  const folders = [...new Set([resolve(cwd, layout.gitDir), resolve(cwd, layout.commonDir)])];
  const watchers = folders.map((folder) => {
    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.file(folder), WATCHED_PATTERN),
    );
    watcher.onDidCreate((uri) => handle(uri, 'create'));
    watcher.onDidChange((uri) => handle(uri, 'change'));
    watcher.onDidDelete((uri) => handle(uri, 'delete'));
    return watcher;
  });

  return {
    dispose(): void {
      disposed = true;
      debouncer.dispose();
      for (const watcher of watchers) watcher.dispose();
    },
  };
}

// Reads the detail of one commit, on demand, when it is selected (FR-026).
// Contract: specs/001-gitmap-branch-map/contracts/git-commands.md (`Detalle`).
import type { CommitDetail } from '../shared/types';
import { DETAIL_FORMAT, parseCommitDetail } from './parse/detail';
import type { RunFn } from './refs';
import { runGit, type RunGitOptions } from './runner';

const HASH = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

export interface ReadDetailOptions extends RunGitOptions {
  run?: RunFn;
  /** Whether a parent is part of the map. */
  isAvailable: (hash: string) => boolean;
}

/**
 * Reads the author, date, message and parents of `hash`. Throws a `GitError` if `git` fails or
 * times out, and an `Error` if the answer is not a commit detail. `hash` must already be one of
 * the map: it is checked to be a full hash so that it can never be taken for an option.
 */
export async function readCommitDetail(
  hash: string,
  options: ReadDetailOptions,
): Promise<CommitDetail> {
  if (!HASH.test(hash)) throw new Error('not a commit hash');
  const run = options.run ?? runGit;
  const git: RunGitOptions = {
    cwd: options.cwd,
    ...(options.gitPath === undefined ? {} : { gitPath: options.gitPath }),
    ...(options.signal === undefined ? {} : { signal: options.signal }),
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
  };
  const result = await run(['show', '-s', '--no-show-signature', DETAIL_FORMAT, hash], git);
  // Invalid UTF-8 (an old encoding in the message) becomes U+FFFD instead of failing.
  const detail = parseCommitDetail(result.stdout.toString('utf8'), options.isAvailable);
  if (!detail || detail.hash !== hash) throw new Error('unexpected output of git show');
  return detail;
}

// Repository layout and reference format (data-model.md `Repo.refFormat`).
// Contract: specs/001-gitmap-branch-map/contracts/git-commands.md.
import type { RefFormat } from '../shared/types';
import { runGit, type GitResult, type RunGitOptions } from './runner';
import { supportsReftable, type GitVersion } from './version';

export type RunFn = (args: readonly string[], options: RunGitOptions) => Promise<GitResult>;

export interface RepoLayout {
  topLevel: string;
  gitDir: string;
  commonDir: string;
}

/** Parses the output of `git rev-parse --show-toplevel --git-dir --git-common-dir`. */
export function parseRepoLayout(stdout: string): RepoLayout | null {
  const lines = stdout.split(/\r?\n/).filter((line) => line !== '');
  const [topLevel, gitDir, commonDir] = lines;
  if (lines.length !== 3 || !topLevel || !gitDir || !commonDir) return null;
  return { topLevel, gitDir, commonDir };
}

/** Fails (GitError) when the folder is not a usable repository: damaged, unsafe, reftable... */
export async function readRepoLayout(
  options: RunGitOptions,
  run: RunFn = runGit,
): Promise<RepoLayout | null> {
  const result = await run(
    ['rev-parse', '--show-toplevel', '--git-dir', '--git-common-dir'],
    options,
  );
  return parseRepoLayout(result.stdout.toString('utf8'));
}

/** `reftable` can only be reported by git 2.45 or later; before that the format is `files`. */
export async function readRefFormat(
  version: GitVersion,
  options: RunGitOptions,
  run: RunFn = runGit,
): Promise<RefFormat> {
  if (!supportsReftable(version)) return 'files';
  const result = await run(['rev-parse', '--show-ref-format'], options);
  return result.stdout.toString('utf8').trim() === 'reftable' ? 'reftable' : 'files';
}

/** True when there is at least one local branch. */
export async function hasLocalBranches(
  options: RunGitOptions,
  run: RunFn = runGit,
): Promise<boolean> {
  const result = await run(
    ['for-each-ref', 'refs/heads', '--count=1', '--format=%(refname)'],
    options,
  );
  return result.stdout.toString('utf8').trim() !== '';
}

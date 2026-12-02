// Repository layout, reference format, references and HEAD (data-model.md `Repo.refFormat`,
// `Ref`). Contract: specs/001-gitmap-branch-map/contracts/git-commands.md.
import type { HeadInfo, Ref, RefFormat } from '../shared/types';
import { parseHead, parseRefs } from './parse/refs';
import { GitError, runGit, type GitResult, type RunGitOptions } from './runner';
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

/** `null` when HEAD does not point to a commit (a repository whose first commit is pending). */
export async function readHead(
  options: RunGitOptions,
  run: RunFn = runGit,
): Promise<HeadInfo | null> {
  let revParse: string;
  try {
    revParse = (await run(['rev-parse', '--verify', '-q', 'HEAD'], options)).stdout.toString(
      'utf8',
    );
  } catch (error) {
    if (error instanceof GitError && error.kind === 'exit') return null;
    throw error;
  }
  let symbolic: string | null = null;
  try {
    symbolic = (await run(['symbolic-ref', '-q', 'HEAD'], options)).stdout.toString('utf8');
  } catch (error) {
    // Exit code 1: HEAD is not a symbolic reference, so it is detached.
    if (!(error instanceof GitError && error.kind === 'exit')) throw error;
  }
  return parseHead(revParse, symbolic);
}

/** Local branches and tags (annotated tags resolved to their commit), plus HEAD when detached. */
export async function readRefs(
  options: RunGitOptions,
  head: HeadInfo | null,
  run: RunFn = runGit,
): Promise<Ref[]> {
  const result = await run(
    [
      'for-each-ref',
      'refs/heads',
      'refs/tags',
      '--format=%(refname)%00%(objectname)%00%(*objectname)',
    ],
    options,
  );
  return parseRefs(result.stdout.toString('utf8'), head);
}

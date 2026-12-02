// Reads the text files a commit changed, against one of its parents (FR-027 to FR-030).
// Contract: specs/001-gitmap-branch-map/contracts/git-commands.md (`Estados`, `Binarios`).
import type { ChangedFile } from '../shared/types';
import { parseChanges } from './parse/changes';
import type { RunFn } from './refs';
import { runGit, type RunGitOptions } from './runner';

const HASH = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const COMPARE = ['-r', '-M', '-z', '--no-ext-diff', '--no-textconv'];
const SEPARATOR = '\x1f';

export interface ParentInfo {
  hash: string;
  short: string;
  subject: string;
}

export interface CommitChanges {
  /** The first line of the message of the commit. */
  subject: string;
  /** Every parent of the commit, in order; empty for the initial commit. */
  parents: ParentInfo[];
  /** The parent the files are compared with (0 by default); -1 for the initial commit. */
  parentIndex: number;
  /** Text files only, in the order of git. */
  files: ChangedFile[];
}

export interface ReadChangesOptions extends RunGitOptions {
  /** Which parent to compare with; the first by default. */
  parentIndex?: number;
  run?: RunFn;
}

function gitOptions(options: ReadChangesOptions): RunGitOptions {
  return {
    cwd: options.cwd,
    ...(options.gitPath === undefined ? {} : { gitPath: options.gitPath }),
    ...(options.signal === undefined ? {} : { signal: options.signal }),
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
  };
}

/** The subject of `hash` and its parents (short hash and subject), in the order of the commit. */
async function readCommit(
  hash: string,
  options: ReadChangesOptions,
): Promise<{ subject: string; parents: ParentInfo[] }> {
  const run = options.run ?? runGit;
  const git = gitOptions(options);
  const head = (await run(['show', '-s', `--format=%s%x1f%P`, hash], git)).stdout
    .toString('utf8')
    .replace(/\n$/, '');
  const [subject = '', parentIds = ''] = head.split(SEPARATOR);
  const ids = parentIds.split(' ').filter((id) => id !== '');
  if (ids.length === 0) return { subject, parents: [] };
  if (!ids.every((id) => HASH.test(id))) throw new Error('unexpected parents');
  const output = (
    await run(['log', '--no-walk=unsorted', '--format=%H%x1f%h%x1f%s', ...ids], git)
  ).stdout.toString('utf8');
  const byHash = new Map<string, ParentInfo>();
  for (const line of output.split('\n')) {
    const [id, short, parentSubject] = line.split(SEPARATOR);
    if (id && short) byHash.set(id, { hash: id, short, subject: parentSubject ?? '' });
  }
  return {
    subject,
    parents: ids.map((id) => byHash.get(id) ?? { hash: id, short: id.slice(0, 7), subject: '' }),
  };
}

/**
 * The text files `hash` changes against its parent number `parentIndex` (the first by default),
 * or against the empty tree if it has none. Binary files, submodules and changes of permissions
 * are not part of the answer. Throws a `GitError` if `git` fails or times out.
 */
export async function readCommitChanges(
  hash: string,
  options: ReadChangesOptions,
): Promise<CommitChanges> {
  if (!HASH.test(hash)) throw new Error('not a commit hash');
  const run = options.run ?? runGit;
  const git = gitOptions(options);
  const { subject, parents } = await readCommit(hash, options);
  const requested = options.parentIndex ?? 0;
  const parentIndex =
    parents.length === 0 ? -1 : Math.min(Math.max(requested, 0), parents.length - 1);
  const target =
    parentIndex < 0
      ? ['--root', '--no-commit-id', hash]
      : [(parents[parentIndex] as ParentInfo).hash, hash];

  const [states, numstat] = await Promise.all([
    run(['diff-tree', ...COMPARE, '--raw', ...target], git),
    run(['diff-tree', ...COMPARE, '--numstat', ...target], git),
  ]);
  const files = parseChanges(states.stdout.toString('utf8'), numstat.stdout.toString('utf8'));
  return { subject, parents, parentIndex, files: files.filter((file) => !file.binary) };
}

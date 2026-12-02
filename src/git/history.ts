// Reads the history of a repository (contracts/git-commands.md): as a stream and without a
// fixed limit of commits. References and HEAD are in refs.ts.
import type { LayoutInput } from '../graph/layout';
import { LogParser, type RawCommit } from './parse/log';
import { readHead, readRefs, type RunFn } from './refs';
import { runGit, spawnGit, type RunGitOptions } from './runner';

/** Commits reachable from the local branches and from HEAD, newest first (topological order). */
export async function readCommits(options: RunGitOptions, withHead: boolean): Promise<RawCommit[]> {
  const args = [
    'log',
    '--topo-order',
    '-z',
    '--branches',
    ...(withHead ? ['HEAD'] : []),
    '--format=%H%x1f%P%x1f%ct%x1f%T%x1f%s',
  ];
  const git = spawnGit(args, { ...options, timeoutMs: null });
  const parser = new LogParser();
  const commits: RawCommit[] = [];
  git.stdout.on('data', (chunk: Buffer) => {
    for (const commit of parser.push(chunk)) commits.push(commit);
  });
  await git.done;
  for (const commit of parser.end()) commits.push(commit);
  return commits;
}

/** Everything the layout needs, read from the repository. */
export async function readHistory(
  options: RunGitOptions,
  run: RunFn = runGit,
): Promise<LayoutInput> {
  const head = await readHead(options, run);
  const [refs, commits] = await Promise.all([
    readRefs(options, head, run),
    readCommits(options, head !== null),
  ]);
  return { commits, refs, head };
}

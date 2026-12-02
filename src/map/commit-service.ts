// Loading of a repository for its map. For now it establishes the state of the map (ready or
// "No Data" with its reason); reading and laying out the history comes with US2.
// Must not import `vscode`.
import { existsSync } from 'node:fs';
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

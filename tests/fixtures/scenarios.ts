// Repository scenarios shared by unit, integration and performance tests (spec edge cases).
import { readdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  BASE_TIME,
  FixtureRepo,
  buildRepo,
  initEmptyRepo,
  newRoot,
  type CommitSpec,
  type RepoSpec,
} from './builder';

const HOUR = 3600;

/** Time of the n-th commit of a scenario (strictly increasing, one hour apart). */
export function at(n: number): number {
  return BASE_TIME + n * HOUR;
}

function commit(
  mark: string,
  ref: string,
  n: number,
  files: CommitSpec['files'],
  extra: Partial<CommitSpec> = {},
): CommitSpec {
  return { mark, ref, message: `${mark}: change ${n}`, time: at(n), files, ...extra };
}

const MAIN = 'refs/heads/main';

export function linearSpec(count = 5): RepoSpec {
  // The first commit also creates a subfolder (to test that subfolders are rejected as repositories).
  const commits = Array.from({ length: count }, (_, i) =>
    commit(`c${i + 1}`, MAIN, i + 1, {
      [`file${i + 1}.txt`]: `content ${i + 1}\n`,
      ...(i === 0 ? { 'docs/readme.txt': 'docs\n' } : {}),
    }),
  );
  return { commits };
}

export function mergesSpec(): RepoSpec {
  return {
    commits: [
      commit('c1', MAIN, 1, { 'a.txt': 'a\n' }),
      commit('f1', 'refs/heads/feature/login', 2, { 'login.txt': '1\n' }, { parents: ['c1'] }),
      commit('c2', MAIN, 3, { 'b.txt': 'b\n' }),
      commit('f2', 'refs/heads/feature/login', 4, { 'login.txt': '2\n' }),
      commit('x1', 'refs/heads/fix/typo', 5, { 'typo.txt': 'fixed\n' }, { parents: ['c2'] }),
      {
        ...commit('m1', MAIN, 6, {}),
        message: "Merge branch 'feature/login'",
        parents: ['c2', 'f2'],
      },
      commit('c3', MAIN, 7, { 'c.txt': 'c\n' }),
    ],
  };
}

/** `develop` integrated by Pull Request merges and released to `main` (FR-015). */
export function developPullRequestSpec(): RepoSpec {
  const dev = 'refs/heads/develop';
  return {
    commits: [
      commit('m0', MAIN, 1, { 'README.md': '# repo\n' }),
      commit('d1', dev, 2, { 'dev.txt': '1\n' }, { parents: ['m0'] }),
      commit('a1', 'refs/heads/feature/a', 3, { 'a.txt': '1\n' }, { parents: ['d1'] }),
      commit('a2', 'refs/heads/feature/a', 4, { 'a.txt': '2\n' }),
      {
        ...commit('pr1', dev, 5, {}),
        message: 'Merge pull request #1 from user/feature/a',
        parents: ['d1', 'a2'],
      },
      commit('b1', 'refs/heads/feature/b', 6, { 'b.txt': '1\n' }, { parents: ['pr1'] }),
      {
        ...commit('pr2', dev, 7, {}),
        message: 'Merge pull request #2 from user/feature/b',
        parents: ['pr1', 'b1'],
      },
      {
        ...commit('rel', MAIN, 8, {}),
        message: "Merge branch 'develop'",
        parents: ['m0', 'pr2'],
      },
    ],
  };
}

export function tagsSpec(): RepoSpec {
  return {
    ...linearSpec(4),
    tags: [
      { name: 'v0.1', target: 'c1' },
      { name: 'v1.0', target: 'c3', message: 'Release 1.0\n', time: at(10) },
      { name: 'v2.0-rc', target: 'c4', message: 'Release candidate\n', time: at(11) },
    ],
  };
}

export function detachedHeadSpec(): RepoSpec {
  return { ...linearSpec(4), head: { detached: 'c3' } };
}

export function binariesSpec(): RepoSpec {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  return {
    commits: [
      commit('c1', MAIN, 1, { 'text.txt': 'one\n', 'image.png': png }),
      commit('c2', MAIN, 2, {
        'text.txt': 'two\n',
        'image.png': Buffer.concat([png, Buffer.from([0x01, 0x00, 0x02])]),
      }),
    ],
  };
}

export function nonUtf8Spec(): RepoSpec {
  // ISO-8859-1 bytes that are not valid UTF-8.
  const latin1 = Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]);
  return {
    commits: [
      commit('c1', MAIN, 1, { 'latin1.txt': latin1 }),
      {
        ...commit('c2', MAIN, 2, { 'latin1.txt': Buffer.from([0x74, 0x65, 0xe9, 0x0a]) }),
        message: Buffer.from([0x43, 0x6f, 0x72, 0x72, 0x65, 0x63, 0x63, 0x69, 0xf3, 0x6e, 0x0a]),
      },
    ],
  };
}

export function remoteBranchesSpec(): RepoSpec {
  return {
    commits: [
      ...linearSpec(3).commits,
      commit(
        'r1',
        'refs/remotes/origin/feature/x',
        4,
        { 'remote.txt': 'x\n' },
        { parents: ['c3'] },
      ),
    ],
    refs: { 'refs/remotes/origin/main': 'c3' },
  };
}

/** `feature/a`, `feature/b` and `feature/c` merged one after another into `develop`. */
export function successiveFeaturesSpec(): RepoSpec {
  const dev = 'refs/heads/develop';
  const commits: CommitSpec[] = [commit('m0', MAIN, 1, { 'README.md': '# repo\n' })];
  commits.push(commit('d0', dev, 2, { 'dev.txt': '0\n' }, { parents: ['m0'] }));
  let previousDev = 'd0';
  let n = 3;
  for (const name of ['a', 'b', 'c']) {
    const ref = `refs/heads/feature/${name}`;
    commits.push(
      commit(`${name}1`, ref, n++, { [`${name}.txt`]: '1\n' }, { parents: [previousDev] }),
    );
    commits.push(commit(`${name}2`, ref, n++, { [`${name}.txt`]: '2\n' }));
    const merge = `pr-${name}`;
    commits.push({
      ...commit(merge, dev, n++, {}),
      message: `Merge pull request from user/feature/${name}`,
      parents: [previousDev, `${name}2`],
    });
    previousDev = merge;
  }
  return { commits };
}

/** Commits to inspect in the strip (US5): bullets, a co-author, a tag and a commit of a line without a branch. */
export function stripSpec(): RepoSpec {
  return {
    commits: [
      commit('c1', MAIN, 1, { 'a.txt': 'a\n' }),
      {
        ...commit('c2', MAIN, 2, { 'a.txt': 'a2\n', 'b.txt': 'b\n' }),
        message:
          'Add login form\n\nThe form now:\n- validates the email\n* shows the errors\n\nCo-authored-by: Grace Hopper <grace@example.com>\n',
      },
      commit('u1', 'refs/heads/topic', 3, { 'u.txt': 'u\n' }, { parents: ['c2'] }),
      { ...commit('m1', MAIN, 4, {}), message: "Merge branch 'topic'", parents: ['c2', 'u1'] },
    ],
    tags: [{ name: 'v1.0', target: 'c2' }],
    // `topic` is gone: its commit is only reachable through the merge (a line without a branch).
    deleteRefs: ['refs/heads/topic'],
  };
}

/**
 * Commits to read the changes of (US6): an initial commit, a rename together with an addition, a
 * modification and a deletion, a commit that only touches a binary, and a merge.
 */
export function changesSpec(): RepoSpec {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const doc = Array.from({ length: 12 }, (_, i) => `line ${i}`).join('\n') + '\n';
  return {
    commits: [
      commit('c1', MAIN, 1, { 'a.txt': 'one\n', 'b.txt': 'bee\n' }),
      commit('c2', MAIN, 2, { 'docs/old.md': doc }),
      commit('c3', MAIN, 3, {
        'docs/old.md': null,
        'docs/new.md': doc,
        'a.txt': 'one\ntwo\n',
        'b.txt': null,
        'c.txt': 'see\n',
        'logo.png': png,
      }),
      commit('c4', MAIN, 4, { 'logo.png': Buffer.concat([png, Buffer.from([0x01, 0x00, 0x02])]) }),
      commit('f1', 'refs/heads/feature', 5, { 'f.txt': 'f\n' }, { parents: ['c4'] }),
      commit('c5', MAIN, 6, { 'a.txt': 'one\ntwo\nthree\n' }),
      {
        ...commit('m1', MAIN, 7, { 'f.txt': 'f\n' }),
        message: "Merge branch 'feature'",
        parents: ['c5', 'f1'],
      },
    ],
    // `feature` is gone: its commit is only reachable through the merge.
    deleteRefs: ['refs/heads/feature'],
  };
}

// ---------------------------------------------------------------------------------------------
// Factories (build the repository on disk)
// ---------------------------------------------------------------------------------------------

export const linear = (count = 5): Promise<FixtureRepo> => buildRepo(linearSpec(count));
export const merges = (): Promise<FixtureRepo> => buildRepo(mergesSpec());
export const developPullRequest = (): Promise<FixtureRepo> => buildRepo(developPullRequestSpec());
export const tags = (): Promise<FixtureRepo> => buildRepo(tagsSpec());
export const detachedHead = (): Promise<FixtureRepo> => buildRepo(detachedHeadSpec());
export const binaries = (): Promise<FixtureRepo> => buildRepo(binariesSpec());
export const nonUtf8 = (): Promise<FixtureRepo> => buildRepo(nonUtf8Spec());
export const remoteBranches = (): Promise<FixtureRepo> => buildRepo(remoteBranchesSpec());
export const successiveFeatures = (): Promise<FixtureRepo> => buildRepo(successiveFeaturesSpec());
export const changesScenario = (): Promise<FixtureRepo> => buildRepo(changesSpec());
export const stripScenario = (): Promise<FixtureRepo> => buildRepo(stripSpec());

/** A repository with no commits (FR-008: "No Data"). */
export const empty = (): Promise<FixtureRepo> => initEmptyRepo();

/** A repository whose objects are gone: `git` fails with a corruption error (FR-008). */
export async function corrupt(): Promise<FixtureRepo> {
  const repo = await linear(3);
  const objects = join(repo.dir, '.git', 'objects');
  for (const entry of readdirSync(objects)) {
    if (entry === 'info') continue;
    await rm(join(objects, entry), { recursive: true, force: true, maxRetries: 5 });
  }
  return repo;
}

/** A linked worktree: its `.git` is a file (FR-004). `dir` is the worktree, not the main repo. */
export async function worktree(): Promise<FixtureRepo> {
  const base = await linear(3);
  const dir = join(base.root, 'wt');
  await base.git('worktree', 'add', '-q', '-b', 'wt-branch', dir);
  return new FixtureRepoView(dir, base);
}

class FixtureRepoView extends FixtureRepo {
  constructor(
    dir: string,
    private readonly base: FixtureRepo,
  ) {
    super(dir, base.root, base.marksMap);
  }

  override async dispose(): Promise<void> {
    await this.base.dispose();
  }
}

/** A folder that is not a repository, for validation tests (FR-004). */
export function notARepository(): string {
  return newRoot('gitmap-plain-');
}

export const SCENARIOS: Record<string, () => Promise<FixtureRepo>> = {
  linear: () => linear(),
  merges,
  developPullRequest,
  tags,
  detachedHead,
  empty,
  corrupt,
  worktree,
  binaries,
  nonUtf8,
  remoteBranches,
  successiveFeatures,
};

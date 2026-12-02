// Assignment of commits to lines of development (FR-015, research R4).
import { describe, expect, it } from 'vitest';
import { assignLines, isDevelopMerge, type LineAssignment } from '../../../src/graph/lines';
import type { HeadInfo, RawCommit, Ref } from '../../../src/shared/types';
import { branch, c, detachedAt, indexOfCommit, onBranch } from './helpers';

function assign(
  oldestFirst: RawCommit[],
  refs: Ref[],
  head: HeadInfo | null = null,
): LineAssignment {
  return assignLines(oldestFirst, refs, head);
}

function lineOf(result: LineAssignment, oldestFirst: RawCommit[], n: number) {
  return result.lines[result.lineOfCommit[indexOfCommit(oldestFirst, n)] as number];
}

describe('priority between branches', () => {
  // 1 <- 2 <- 3, and the branches point at different commits of the same chain.
  const chain = [c(1, []), c(2, [1]), c(3, [2])];

  it('gives a shared commit to main, then develop, then the others alphabetically', () => {
    const result = assign(chain, [branch('alpha', 3), branch('develop', 2), branch('main', 1)]);
    expect(lineOf(result, chain, 1)?.branch).toBe('main');
    expect(lineOf(result, chain, 2)?.branch).toBe('develop');
    expect(lineOf(result, chain, 3)?.branch).toBe('alpha');
  });

  it('uses master when there is no main, and main before master when both exist', () => {
    const onlyMaster = assign(chain, [branch('master', 3), branch('alpha', 3)]);
    expect(lineOf(onlyMaster, chain, 3)?.branch).toBe('master');
    const both = assign(chain, [branch('master', 3), branch('main', 3)]);
    expect(lineOf(both, chain, 3)?.branch).toBe('main');
  });

  it('puts the branch of HEAD first when there is no main, master nor develop', () => {
    const result = assign(
      chain,
      [branch('alpha', 3), branch('zeta', 3, true)],
      onBranch('zeta', 3),
    );
    expect(lineOf(result, chain, 3)?.branch).toBe('zeta');
  });

  it('with a detached HEAD, puts first the branch whose tip is the most recent', () => {
    const commits = [c(1, []), c(2, [1], 'old tip', 10), c(3, [1], 'new tip', 99)];
    const result = assign(commits, [branch('alpha', 2), branch('zeta', 3)], detachedAt(3));
    // Both share commit 1; the branch with the most recent tip (zeta) takes it.
    expect(lineOf(result, commits, 1)?.branch).toBe('zeta');
  });

  it('does not let the priority of HEAD override main when main exists', () => {
    const result = assign(
      chain,
      [branch('feature/x', 3, true), branch('main', 3)],
      onBranch('feature/x', 3),
    );
    expect(lineOf(result, chain, 3)?.branch).toBe('main');
  });

  it('leaves no line for a branch whose commits all belong to a better one', () => {
    const result = assign(chain, [branch('main', 3), branch('alpha', 2)]);
    expect(result.lines.map((l) => l.branch)).toEqual(['main']);
  });
});

describe('kinds, colours and lane ownership', () => {
  const commits = [c(1, []), c(2, [1]), c(3, [1]), c(4, [1]), c(5, [1]), c(6, [1])];
  const refs = [
    branch('main', 2),
    branch('develop', 3),
    branch('feature/a', 4),
    branch('claude/x', 5),
    branch('claude/y', 6),
  ];

  it('names the kind and the colour of every line', () => {
    const result = assign(commits, refs);
    const byName = Object.fromEntries(result.lines.map((l) => [l.branch, l]));
    expect(byName.main).toMatchObject({ kind: 'main', colorKey: 'blue' });
    expect(byName.develop).toMatchObject({ kind: 'develop', colorKey: 'green' });
    expect(byName['feature/a']).toMatchObject({ kind: 'feature', colorKey: 'yellow' });
  });

  it('alternates violet and pink between the other branches, in priority order', () => {
    const result = assign(commits, refs);
    const others = result.lines.filter((l) => l.kind === 'other');
    expect(others.map((l) => l.branch)).toEqual(['claude/x', 'claude/y']);
    expect(others.map((l) => l.colorKey)).toEqual(['violet', 'pink']);
  });

  it('gives own lanes to main and develop but not to the other branches', () => {
    const result = assign(commits, refs);
    const byName = Object.fromEntries(result.lines.map((l) => [l.branch, l]));
    expect(byName.main).toMatchObject({ own: true, label: 'main' });
    expect(byName.develop).toMatchObject({ own: true, label: 'develop' });
    expect(byName['feature/a']).toMatchObject({ own: false, label: null });
    expect(byName['claude/x']).toMatchObject({ own: false, label: null });
  });

  it('gives an own lane to the priority branch (the one of HEAD) even with a main', () => {
    const result = assign(commits, refs, onBranch('claude/y', 6));
    const byName = Object.fromEntries(result.lines.map((l) => [l.branch, l]));
    expect(byName['claude/y']).toMatchObject({ own: true, label: 'claude/y' });
    expect(byName['claude/x']?.own).toBe(false);
  });

  it('gives an own lane to the priority branch when it is the first of all', () => {
    const alone = [c(1, []), c(2, [1])];
    const result = assign(
      alone,
      [branch('zeta', 2, true), branch('alpha', 2)],
      onBranch('zeta', 2),
    );
    expect(result.lines[0]).toMatchObject({ branch: 'zeta', own: true, label: 'zeta' });
  });
});

describe('segments of develop identified by a merge', () => {
  // main: 1 <- 2 <- M(4, merges 3); develop commits: 3 (child of 1).
  const withTitle = (title: string) => [c(1, []), c(2, [1]), c(3, [1]), c(4, [2, 3], title)];
  const refs = [branch('main', 4, true)];

  it.each([
    'Merge pull request #12 from user/develop',
    "Merge branch 'develop'",
    "Merge branch 'develop' into main",
    "Merge remote-tracking branch 'origin/develop'",
    "Merge remote-tracking branch 'origin/develop' into main",
  ])('takes the second parent of "%s" for develop', (title) => {
    const commits = withTitle(title);
    const result = assign(commits, refs, onBranch('main', 4));
    const line = lineOf(result, commits, 3);
    expect(line).toMatchObject({
      kind: 'develop',
      branch: null,
      colorKey: 'green',
      own: true,
      label: 'develop',
    });
    expect(lineOf(result, commits, 4)?.branch).toBe('main');
  });

  it.each([
    "Merge branch 'develop-2'",
    "Merge branch 'feature/develop'",
    'Merge pull request #12 from user/feature/develop',
    'Merge pull request #12 from user/developer',
    "Merge remote-tracking branch 'origin/develop-old'",
    'Merged develop',
    'merge branch develop',
  ])('does not take the second parent of "%s"', (title) => {
    const commits = withTitle(title);
    const result = assign(commits, refs, onBranch('main', 4));
    expect(lineOf(result, commits, 3)?.kind).toBe('unnamed');
  });

  it('follows the first parent of the segment until a commit that already has a line', () => {
    // develop commits 3 <- 5 (5 is the second parent), both after the fork at 1.
    const commits = [
      c(1, []),
      c(2, [1]),
      c(3, [1]),
      c(5, [3]),
      c(6, [2, 5], "Merge branch 'develop'"),
    ];
    const result = assign(commits, [branch('main', 6)], onBranch('main', 6));
    expect(lineOf(result, commits, 5)?.kind).toBe('develop');
    expect(lineOf(result, commits, 3)?.kind).toBe('develop');
    expect(lineOf(result, commits, 1)?.branch).toBe('main');
  });

  it('lets the most recent merge keep the commits that two segments share', () => {
    // main: 1 <- 2 <- M1(5: merges 3) <- 6 <- M2(8: merges 7); develop: 3 <- 4 <- 7 over the fork 1.
    const commits = [
      c(1, []),
      c(2, [1]),
      c(3, [1]),
      c(4, [3]),
      c(5, [2, 4], 'Merge pull request #1 from user/develop'),
      c(6, [5]),
      c(7, [4]),
      c(8, [6, 7], "Merge branch 'develop'"),
    ];
    const result = assign(commits, [branch('main', 8)], onBranch('main', 8));
    const segments = new Set([3, 4, 7].map((n) => lineOf(result, commits, n)?.id));
    expect([3, 4, 7].every((n) => lineOf(result, commits, n)?.kind === 'develop')).toBe(true);
    // The newest merge claimed everything: one segment line.
    expect(segments.size).toBe(1);
  });

  it('gives the segments the priority of develop, above the other branches', () => {
    const commits = [c(1, []), c(2, [1]), c(3, [1]), c(4, [2, 3], "Merge branch 'develop'")];
    const result = assign(commits, [branch('main', 4), branch('alpha', 3)], onBranch('main', 4));
    expect(lineOf(result, commits, 3)?.kind).toBe('develop');
    expect(result.lines.some((l) => l.branch === 'alpha')).toBe(false);
  });

  it('isDevelopMerge recognises the three formats only on merges', () => {
    expect(isDevelopMerge(c(4, [2, 3], 'Merge pull request #7 from a/develop'))).toBe(true);
    expect(isDevelopMerge(c(4, [2, 3], "Merge branch 'develop'"))).toBe(true);
    expect(isDevelopMerge(c(4, [2, 3], "Merge remote-tracking branch 'origin/develop'"))).toBe(
      true,
    );
    expect(isDevelopMerge(c(4, [2], "Merge branch 'develop'"))).toBe(false);
    expect(isDevelopMerge(c(4, [2, 3], 'Merge pull request #7 from a/feature'))).toBe(false);
  });
});

describe('the rest of the commits', () => {
  it('draws a detached HEAD that no branch reaches on its own line', () => {
    const commits = [c(1, []), c(2, [1]), c(3, [1])];
    const result = assign(commits, [branch('main', 2)], detachedAt(3));
    expect(lineOf(result, commits, 3)).toMatchObject({ kind: 'head', own: true, label: 'HEAD' });
  });

  it('gives no line to a detached HEAD that is a branch tip', () => {
    const commits = [c(1, []), c(2, [1])];
    const result = assign(commits, [branch('main', 2)], detachedAt(2));
    expect(result.lines.map((l) => l.kind)).toEqual(['main']);
  });

  it('puts the commits that no branch claims on lines without a branch', () => {
    // 3 merges 2 (a merged and deleted branch) into main.
    const commits = [c(1, []), c(2, [1]), c(3, [1, 2], 'Merge feature')];
    const result = assign(commits, [branch('main', 3)]);
    expect(lineOf(result, commits, 2)).toMatchObject({
      kind: 'unnamed',
      branch: null,
      own: false,
      label: null,
    });
  });

  it('draws the lines without a branch in grey and does not spend the violet/pink alternation on them', () => {
    const commits = [c(1, []), c(2, [1]), c(3, [1]), c(4, [1, 2, 3], 'Octopus')];
    const result = assign(commits, [branch('main', 4)]);
    const unnamed = result.lines.filter((l) => l.kind === 'unnamed');
    expect(unnamed).toHaveLength(2);
    expect(unnamed.every((l) => l.colorKey === 'grey')).toBe(true);
  });

  it('assigns every commit to exactly one line', () => {
    const commits = [c(1, []), c(2, [1]), c(3, [1]), c(4, [2, 3]), c(5, [4])];
    const result = assign(commits, [branch('main', 5)]);
    expect(result.lineOfCommit).toHaveLength(commits.length);
    expect(result.lineOfCommit.every((id) => id >= 0 && id < result.lines.length)).toBe(true);
  });
});

describe('spans of the lines (what a lane has to hold)', () => {
  it('goes from the fork to the merge that integrates the line', () => {
    // main: 1 <- 2 <- M(5); feature: 3 <- 4 over 1; M merges 4.
    const commits = [c(1, []), c(2, [1]), c(3, [1]), c(4, [3]), c(5, [2, 4], 'Merge feature/x')];
    const result = assign(commits, [branch('main', 5), branch('feature/x', 4)]);
    const feature = lineOf(result, commits, 4);
    expect(feature?.spanStart).toBe(indexOfCommit(commits, 1));
    expect(feature?.spanEnd).toBe(indexOfCommit(commits, 5));
  });

  it('is just the commits of a line that nobody merged', () => {
    const commits = [c(1, []), c(2, [1]), c(3, [1])];
    const result = assign(commits, [branch('main', 2), branch('alpha', 3)]);
    const alpha = lineOf(result, commits, 3);
    expect(alpha?.spanStart).toBe(indexOfCommit(commits, 1));
    expect(alpha?.spanEnd).toBe(indexOfCommit(commits, 3));
  });

  it('starts at its first commit when the line has no parent', () => {
    const commits = [c(1, []), c(2, [1])];
    const result = assign(commits, [branch('main', 2)]);
    expect(result.lines[0]).toMatchObject({ spanStart: 0, spanEnd: 1 });
  });
});

describe('the commit that repeats on the develop lane', () => {
  it('is reported when the tip of develop is on the line of main', () => {
    const commits = [c(1, []), c(2, [1]), c(3, [2])];
    const result = assign(commits, [branch('main', 3), branch('develop', 3)]);
    expect(result.developGhostAt).toBe(indexOfCommit(commits, 3));
    expect(result.lines.find((l) => l.kind === 'develop')?.branch).toBe('develop');
  });

  it('works with master and with a tip in the middle of the line', () => {
    const commits = [c(1, []), c(2, [1]), c(3, [2])];
    const result = assign(commits, [branch('master', 3), branch('develop', 2)]);
    expect(result.developGhostAt).toBe(indexOfCommit(commits, 2));
  });

  it('is not reported when develop has its own commits or does not exist', () => {
    const commits = [c(1, []), c(2, [1]), c(3, [1])];
    expect(assign(commits, [branch('main', 2), branch('develop', 3)]).developGhostAt).toBeNull();
    expect(assign(commits, [branch('main', 2)]).developGhostAt).toBeNull();
  });
});

// The commit that repeats on the lane of develop (FR-015, AC-23).
import { describe, expect, it } from 'vitest';
import { layout } from '../../../src/graph/layout';
import type { Commit, HeadInfo, RawCommit, Ref, Snapshot } from '../../../src/shared/types';
import { branch, c, h, onBranch } from './helpers';

function snapshotOf(oldestFirst: RawCommit[], refs: Ref[], head: HeadInfo | null): Snapshot {
  return layout({ commits: [...oldestFirst].reverse(), refs, head });
}

// main: 1 <- 2 <- 5 (merge of develop by Pull Request) <- 6; develop: 3 <- 4 over 1.
// develop was then advanced up to main, so its tip is commit 6, on the line of main.
const HISTORY = [
  c(1, []),
  c(2, [1]),
  c(3, [1]),
  c(4, [3]),
  c(5, [2, 4], 'Merge pull request #1 from user/develop'),
  c(6, [5]),
];
const REFS = [branch('main', 6, true), branch('develop', 6)];
const HEAD = onBranch('main', 6);

const ghostOf = (s: Snapshot): Commit | undefined => s.commits.find((x) => x.ghostOf !== null);

describe('develop integrated into main and advanced up to main (AC-23)', () => {
  const snapshot = snapshotOf(HISTORY, REFS, HEAD);

  it('repeats the shared commit on the lane of develop as the same commit', () => {
    const ghost = ghostOf(snapshot);
    const real = snapshot.commits.find((x) => x.hash === h(6) && x.ghostOf === null);
    expect(ghost).toBeDefined();
    expect(real).toBeDefined();
    expect(ghost?.hash).toBe(h(6));
    expect(ghost?.ghostOf).toBe(h(6));
    expect(ghost?.x).toBe(real?.x);
    expect(ghost?.lane).not.toBe(real?.lane);
  });

  it('does not change the number of commits', () => {
    expect(snapshot.counts.commits).toBe(6);
    expect(snapshot.commits.filter((x) => x.ghostOf === null)).toHaveLength(6);
    expect(snapshot.commits).toHaveLength(7);
  });

  it('puts the repetition right after the real commit and keeps the order by x', () => {
    const at = snapshot.commits.findIndex((x) => x.ghostOf !== null);
    expect(snapshot.commits[at - 1]?.hash).toBe(h(6));
    const xs = snapshot.commits.map((x) => x.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
  });

  it('joins the repetition to the real commit with a green line', () => {
    const at = snapshot.commits.findIndex((x) => x.ghostOf !== null);
    const edge = snapshot.edges.find((e) => e.ghost);
    expect(edge).toEqual({ from: at, to: at - 1, kind: 'first', ghost: true });
    expect(snapshot.edges.filter((e) => e.ghost)).toHaveLength(1);
  });

  it('draws the lane of develop in green with the integrated segment in it', () => {
    const ghost = ghostOf(snapshot) as Commit;
    const line = snapshot.lines.find((l) => l.id === ghost.lineId);
    expect(line).toMatchObject({ kind: 'develop', colorKey: 'green', branch: 'develop' });
    expect(snapshot.lanes[ghost.lane]).toMatchObject({ own: true, label: 'develop' });
    const segment = snapshot.commits.filter((x) => x.hash === h(3) || x.hash === h(4));
    expect(segment.every((x) => x.lane === ghost.lane)).toBe(true);
  });

  it('keeps main in its own lane, above develop', () => {
    const main = snapshot.lanes.findIndex((l) => l.label === 'main');
    const develop = snapshot.lanes.findIndex((l) => l.label === 'develop');
    expect(main).toBe(0);
    expect(develop).toBe(1);
  });

  it('does not count the repetition as a commit in the edges of the real one', () => {
    const real = snapshot.commits.findIndex((x) => x.hash === h(6) && x.ghostOf === null);
    const parentsOfReal = snapshot.edges.filter((e) => e.from === real && !e.ghost);
    expect(parentsOfReal).toHaveLength(1);
  });
});

describe('when develop is not repeated', () => {
  it('has no repetition when develop has its own commits', () => {
    const history = [c(1, []), c(2, [1]), c(3, [1])];
    const s = snapshotOf(
      history,
      [branch('main', 2, true), branch('develop', 3)],
      onBranch('main', 2),
    );
    expect(ghostOf(s)).toBeUndefined();
    expect(s.edges.some((e) => e.ghost)).toBe(false);
  });

  it('has no repetition when there is no develop', () => {
    const s = snapshotOf(HISTORY, [branch('main', 6, true)], HEAD);
    expect(ghostOf(s)).toBeUndefined();
  });

  it('repeats the commit where develop points when that commit is in the middle of main', () => {
    const s = snapshotOf(
      [c(1, []), c(2, [1]), c(3, [2])],
      [branch('main', 3, true), branch('develop', 2)],
      onBranch('main', 3),
    );
    expect(ghostOf(s)?.hash).toBe(h(2));
    expect(s.counts.commits).toBe(3);
  });

  it('works with master in place of main', () => {
    const s = snapshotOf(
      [c(1, []), c(2, [1])],
      [branch('master', 2, true), branch('develop', 2)],
      onBranch('master', 2),
    );
    expect(ghostOf(s)?.hash).toBe(h(2));
  });
});

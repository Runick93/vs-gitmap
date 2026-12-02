// Initial layout (US2): x is the topological rank (parents to the left of their children), one
// edge per parent, and one row per line as a provisional lane assignment (US3 replaces it).
import { describe, expect, it } from 'vitest';
import { layout, type LayoutInput } from '../../../src/graph/layout';
import type { RawCommit } from '../../../src/shared/types';
import type { HeadInfo, Ref } from '../../../src/shared/types';

const h = (n: number): string => n.toString(16).padStart(40, '0');

function raw(n: number, parents: number[], time = n, subject = `commit ${n}`): RawCommit {
  return {
    hash: h(n),
    short: h(n).slice(0, 7),
    parents: parents.map(h),
    committerTime: time,
    subject,
    kind: parents.length > 1 ? 'merge' : subject.startsWith('Revert "') ? 'revert' : 'commit',
  };
}

function branch(name: string, tip: number, isHead = false): Ref {
  return { name, kind: 'branch', target: h(tip), isHead };
}

function input(commitsNewestFirst: RawCommit[], refs: Ref[], head: HeadInfo | null): LayoutInput {
  return { commits: commitsNewestFirst, refs, head };
}

const ON_MAIN = (tip: number): HeadInfo => ({ detached: false, branch: 'main', target: h(tip) });

describe('order and edges', () => {
  it('puts A to the left, B in the middle and C to the right (AC-19)', () => {
    const snapshot = layout(
      input([raw(3, [2]), raw(2, [1]), raw(1, [])], [branch('main', 3, true)], ON_MAIN(3)),
    );
    expect(snapshot.commits.map((c) => c.hash)).toEqual([h(1), h(2), h(3)]);
    expect(snapshot.commits.map((c) => c.x)).toEqual([0, 1, 2]);
    expect(snapshot.edges).toEqual([
      { from: 1, to: 0, kind: 'first', ghost: false },
      { from: 2, to: 1, kind: 'first', ghost: false },
    ]);
  });

  it('gives a merge an edge to each of its parents (AC-25)', () => {
    const snapshot = layout(
      input(
        [raw(4, [2, 3]), raw(3, [1]), raw(2, [1]), raw(1, [])],
        [branch('main', 4, true), branch('feature', 3)],
        ON_MAIN(4),
      ),
    );
    const index = (n: number): number => snapshot.commits.findIndex((c) => c.hash === h(n));
    const fromMerge = snapshot.edges.filter((e) => e.from === index(4));
    expect(fromMerge).toEqual(
      expect.arrayContaining([
        { from: index(4), to: index(2), kind: 'first', ghost: false },
        { from: index(4), to: index(3), kind: 'merge', ghost: false },
      ]),
    );
    expect(fromMerge).toHaveLength(2);
    expect(snapshot.commits[index(4)]?.kind).toBe('merge');
  });

  it('keeps the kind of each commit (merge, revert)', () => {
    const snapshot = layout(
      input(
        [raw(3, [1, 2]), raw(2, [1], 2, 'Revert "x"'), raw(1, [])],
        [branch('main', 3, true)],
        ON_MAIN(3),
      ),
    );
    expect(snapshot.commits.map((c) => c.kind)).toEqual(['commit', 'revert', 'merge']);
  });

  it('counts the local branches and the commits (FR-037)', () => {
    const snapshot = layout(
      input(
        [raw(3, [2]), raw(2, [1]), raw(1, [])],
        [
          branch('main', 3, true),
          branch('dev', 2),
          { name: 'v1', kind: 'tag', target: h(1), isHead: false },
        ],
        ON_MAIN(3),
      ),
    );
    expect(snapshot.counts).toEqual({ branches: 2, commits: 3 });
    expect(snapshot.truncated).toBe(false);
  });

  it('skips the edge to a parent that is not in the history (shallow clone)', () => {
    const snapshot = layout(
      input([raw(2, [1, 99]), raw(1, [])], [branch('main', 2, true)], ON_MAIN(2)),
    );
    expect(snapshot.commits).toHaveLength(2);
    expect(snapshot.edges).toEqual([{ from: 1, to: 0, kind: 'first', ghost: false }]);
  });

  it('keeps a first parent that is missing from becoming a "merge" edge of the second', () => {
    const snapshot = layout(
      input([raw(3, [99, 1]), raw(1, [])], [branch('main', 3, true)], ON_MAIN(3)),
    );
    expect(snapshot.edges).toEqual([{ from: 1, to: 0, kind: 'merge', ghost: false }]);
  });

  it('is deterministic', () => {
    const make = (): LayoutInput =>
      input(
        [raw(4, [2, 3]), raw(3, [1]), raw(2, [1]), raw(1, [])],
        [branch('main', 4, true), branch('feature', 3)],
        ON_MAIN(4),
      );
    expect(layout(make())).toEqual(layout(make()));
  });

  it('handles an empty list of commits', () => {
    const snapshot = layout(input([], [], null));
    expect(snapshot.commits).toEqual([]);
    expect(snapshot.counts).toEqual({ branches: 0, commits: 0 });
  });
});

describe('parents are always to the left of their children', () => {
  function randomDag(count: number, seed: number): RawCommit[] {
    let state = seed;
    const random = (): number => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 2 ** 32;
    };
    const oldestFirst: RawCommit[] = [];
    for (let n = 1; n <= count; n++) {
      const parents: number[] = [];
      if (n > 1) {
        parents.push(n - 1 - Math.floor(random() * Math.min(n - 1, 5)));
        if (random() < 0.25 && n > 2) {
          const second = 1 + Math.floor(random() * (n - 1));
          if (!parents.includes(second)) parents.push(second);
        }
      }
      oldestFirst.push(raw(n, parents));
    }
    return oldestFirst.reverse();
  }

  function check(commitsNewestFirst: RawCommit[]): void {
    const snapshot = layout(
      input(commitsNewestFirst, [branch('main', commitsNewestFirst.length, true)], null),
    );
    expect(snapshot.commits).toHaveLength(commitsNewestFirst.length);
    expect(new Set(snapshot.commits.map((c) => c.x)).size).toBe(snapshot.commits.length);
    for (const edge of snapshot.edges) {
      const child = snapshot.commits[edge.from];
      const parent = snapshot.commits[edge.to];
      expect(parent?.x).toBeLessThan(child?.x ?? -1);
    }
    snapshot.commits.forEach((c, i) => expect(c.x).toBe(i));
  }

  it.each([1, 2, 3, 4, 5])('in a random history (seed %i)', (seed) => {
    check(randomDag(300, seed));
  });

  it('even when the input is not in topological order', () => {
    const history = randomDag(200, 7);
    const shuffled = [...history].sort((a, b) => (a.hash < b.hash ? 1 : -1));
    check(shuffled);
  });
});

describe('lines (provisional: one row per line)', () => {
  const history = [raw(5, [3, 4]), raw(4, [2]), raw(3, [2]), raw(2, [1]), raw(1, [])];
  const refs = [branch('main', 5, true), branch('feature', 4)];

  it('assigns the commits of a branch to its line, giving priority to main', () => {
    const snapshot = layout(input(history, refs, ON_MAIN(5)));
    const main = snapshot.lines.find((l) => l.branch === 'main');
    const feature = snapshot.lines.find((l) => l.branch === 'feature');
    const lineOf = (n: number): number | undefined =>
      snapshot.commits.find((c) => c.hash === h(n))?.lineId;
    expect(main).toBeDefined();
    expect(feature).toBeDefined();
    expect([5, 3, 2, 1].map(lineOf)).toEqual([main?.id, main?.id, main?.id, main?.id]);
    expect(lineOf(4)).toBe(feature?.id);
  });

  it('puts every line in its own row and every commit in the row of its line', () => {
    const snapshot = layout(input(history, refs, ON_MAIN(5)));
    const lanes = snapshot.lines.map((l) => l.lane);
    expect(new Set(lanes).size).toBe(lanes.length);
    for (const commit of snapshot.commits) {
      expect(commit.lane).toBe(snapshot.lines.find((l) => l.id === commit.lineId)?.lane);
    }
    expect(snapshot.lanes).toHaveLength(snapshot.lines.length);
  });

  it('names the lane of a branch line and gives it the kind and colour of its name', () => {
    const snapshot = layout(
      input(
        [raw(4, [1]), raw(3, [1]), raw(2, [1]), raw(1, [])],
        [branch('main', 4, true), branch('develop', 3), branch('feature/x', 2)],
        ON_MAIN(4),
      ),
    );
    const find = (name: string) => snapshot.lines.find((l) => l.branch === name);
    expect(find('main')).toMatchObject({ kind: 'main', colorKey: 'blue' });
    expect(find('develop')).toMatchObject({ kind: 'develop', colorKey: 'green' });
    expect(find('feature/x')).toMatchObject({ kind: 'feature', colorKey: 'yellow' });
    const mainLane = snapshot.lanes.find((l) => l.index === find('main')?.lane);
    expect(mainLane).toMatchObject({ own: true, label: 'main' });
  });

  it('puts main first, then develop, then the others alphabetically', () => {
    const snapshot = layout(
      input(
        [raw(5, [1]), raw(4, [1]), raw(3, [1]), raw(2, [1]), raw(1, [])],
        [branch('zeta', 5), branch('alpha', 4), branch('develop', 3), branch('main', 2, true)],
        ON_MAIN(2),
      ),
    );
    const order = [...snapshot.lines].sort((a, b) => a.lane - b.lane).map((l) => l.branch);
    expect(order).toEqual(['main', 'develop', 'alpha', 'zeta']);
  });

  it('gives commits that no branch claims an unnamed line', () => {
    // 3 merges 2 (a deleted branch) into main; only main exists.
    const snapshot = layout(
      input([raw(3, [1, 2]), raw(2, [1]), raw(1, [])], [branch('main', 3, true)], ON_MAIN(3)),
    );
    const orphan = snapshot.commits.find((c) => c.hash === h(2));
    const line = snapshot.lines.find((l) => l.id === orphan?.lineId);
    expect(line).toMatchObject({ branch: null, kind: 'unnamed', colorKey: 'grey' });
    expect(snapshot.lanes.find((l) => l.index === line?.lane)).toMatchObject({
      own: false,
      label: null,
    });
  });

  it('draws a detached HEAD that no branch reaches on its own line', () => {
    const head: HeadInfo = { detached: true, target: h(3) };
    const snapshot = layout(
      input(
        [raw(3, [1]), raw(2, [1]), raw(1, [])],
        [branch('main', 2), { name: 'HEAD', kind: 'head', target: h(3), isHead: true }],
        head,
      ),
    );
    const detached = snapshot.commits.find((c) => c.hash === h(3));
    const line = snapshot.lines.find((l) => l.id === detached?.lineId);
    expect(line).toMatchObject({ kind: 'head' });
    expect(snapshot.counts).toEqual({ branches: 1, commits: 3 });
  });

  it('does not duplicate a commit when HEAD is detached on a branch tip', () => {
    const head: HeadInfo = { detached: true, target: h(2) };
    const snapshot = layout(
      input(
        [raw(2, [1]), raw(1, [])],
        [branch('main', 2), { name: 'HEAD', kind: 'head', target: h(2), isHead: true }],
        head,
      ),
    );
    expect(snapshot.commits).toHaveLength(2);
    const line = snapshot.lines.find((l) => l.id === snapshot.commits[1]?.lineId);
    expect(line?.branch).toBe('main');
  });

  it('keeps the HEAD information', () => {
    const head = ON_MAIN(5);
    expect(layout(input(history, refs, head)).head).toEqual(head);
    expect(layout(input(history, refs, null)).head).toBeNull();
  });
});

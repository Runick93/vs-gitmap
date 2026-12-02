// A branch that was integrated with "squash and merge" (RF-53): the commit that results has one
// parent and no link to the branch, so the integration is inferred from the identical tree.
import { describe, expect, it } from 'vitest';
import { layout } from '../../../src/graph/layout';
import type { RawCommit, Ref } from '../../../src/shared/types';

const h = (n: number): string => n.toString(16).padStart(40, '0');

function raw(n: number, parents: number[], tree: string, time = n): RawCommit {
  return {
    hash: h(n),
    short: h(n).slice(0, 7),
    parents: parents.map(h),
    committerTime: time,
    subject: `commit ${n}`,
    tree,
    kind: 'commit',
  };
}

const branch = (name: string, tip: number): Ref => ({
  name,
  kind: 'branch',
  target: h(tip),
  isHead: name === 'main',
});

const run = (commitsNewestFirst: RawCommit[], refs: Ref[]) =>
  layout({ commits: commitsNewestFirst, refs, head: null });

describe('squash and merge (RF-53)', () => {
  // main: 1 - 4 (squash of the branch); feat: 1 - 2 - 3, with the tree of 3 equal to the one of 4.
  const commits = [raw(4, [1], 'T3'), raw(3, [2], 'T3'), raw(2, [1], 'T2'), raw(1, [], 'T1')];

  it('draws an integration edge from the tip of the branch to the squash commit', () => {
    const snapshot = run(commits, [branch('main', 4), branch('feat', 3)]);
    const merges = snapshot.edges.filter((edge) => edge.kind === 'merge');
    const at = (n: number) => snapshot.commits.findIndex((c) => c.hash === h(n));
    expect(merges).toEqual([{ from: at(4), to: at(3), kind: 'merge', ghost: false }]);
  });

  it('keeps the edges ordered by their child', () => {
    const snapshot = run(commits, [branch('main', 4), branch('feat', 3)]);
    const froms = snapshot.edges.map((edge) => edge.from);
    expect(froms).toEqual([...froms].sort((a, b) => a - b));
  });

  it('infers nothing when no tree matches (main moved on before the squash)', () => {
    const moved = [raw(4, [1], 'OTHER'), commits[1]!, commits[2]!, commits[3]!];
    const snapshot = run(moved, [branch('main', 4), branch('feat', 3)]);
    expect(snapshot.edges.filter((edge) => edge.kind === 'merge')).toEqual([]);
  });

  it('infers nothing for a branch whose tip already has children', () => {
    // 3 is the tip of feat but main continues from it (fast-forward): already linked.
    const forwarded = [raw(4, [3], 'T3'), commits[1]!, commits[2]!, commits[3]!];
    const snapshot = run(forwarded, [branch('main', 4), branch('feat', 3)]);
    expect(snapshot.edges.filter((edge) => edge.kind === 'merge')).toEqual([]);
  });

  it('infers nothing when the commits carry no tree', () => {
    const bare = commits.map((c) => ({ ...c, tree: undefined }) as RawCommit);
    const snapshot = run(bare, [branch('main', 4), branch('feat', 3)]);
    expect(snapshot.edges.filter((edge) => edge.kind === 'merge')).toEqual([]);
  });
});

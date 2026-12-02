// Layout of the map: `x` is the topological rank (parents to the left of their children), one edge
// per parent, lines and lanes (lines.ts, lanes.ts) and the commit that repeats on the lane of
// develop. A pure function of (commits, references, HEAD): it runs in the worker and is tested
// without VS Code. Must not import `vscode`.
import type { Commit, Edge, HeadInfo, Line, RawCommit, Ref, Snapshot } from '../shared/types';
import { assignLanes } from './lanes';
import { assignLines } from './lines';

export interface LayoutInput {
  /** Newest first, as `git log --topo-order` prints them. */
  commits: RawCommit[];
  refs: Ref[];
  head: HeadInfo | null;
}

/** Oldest first, with every parent before its children. Duplicates are dropped. */
function topologicalOrder(newestFirst: readonly RawCommit[]): RawCommit[] {
  const seen = new Set<string>();
  const oldestFirst: RawCommit[] = [];
  for (let i = newestFirst.length - 1; i >= 0; i--) {
    const commit = newestFirst[i] as RawCommit;
    if (!seen.has(commit.hash)) {
      seen.add(commit.hash);
      oldestFirst.push(commit);
    }
  }

  // `git log --topo-order` already guarantees this; check it and repair the order otherwise.
  const position = new Map<string, number>();
  oldestFirst.forEach((commit, index) => position.set(commit.hash, index));
  const valid = oldestFirst.every((commit, index) =>
    commit.parents.every((parent) => (position.get(parent) ?? -1) < index),
  );
  if (valid) return oldestFirst;

  // Depth-first, parents before children, keeping the given order for the rest.
  const byHash = new Map(oldestFirst.map((commit) => [commit.hash, commit]));
  const done = new Set<string>();
  const ordered: RawCommit[] = [];
  for (const root of oldestFirst) {
    if (done.has(root.hash)) continue;
    const stack: Array<{ commit: RawCommit; next: number }> = [{ commit: root, next: 0 }];
    done.add(root.hash);
    while (stack.length > 0) {
      const frame = stack[stack.length - 1] as { commit: RawCommit; next: number };
      const parentHash = frame.commit.parents[frame.next++];
      if (parentHash === undefined) {
        ordered.push(frame.commit);
        stack.pop();
        continue;
      }
      const parent = byHash.get(parentHash);
      if (parent && !done.has(parentHash)) {
        done.add(parentHash);
        stack.push({ commit: parent, next: 0 });
      }
    }
  }
  return ordered;
}

/**
 * "Squash and merge" leaves a commit with a single parent and no link to the branch (RF-53). When
 * the tip of a branch that nothing builds on has the same tree as a later commit of one parent,
 * that commit is taken as its integration. Returns, by commit, the tips it integrates.
 */
function squashesOf(
  ordered: readonly RawCommit[],
  indexOf: ReadonlyMap<string, number>,
  refs: readonly Ref[],
): Map<number, number[]> {
  const hasChild = new Set<number>();
  const byTree = new Map<string, number[]>();
  ordered.forEach((commit, index) => {
    for (const parent of commit.parents) {
      const at = indexOf.get(parent);
      if (at !== undefined) hasChild.add(at);
    }
    if (commit.tree !== undefined && commit.parents.length === 1) {
      const same = byTree.get(commit.tree);
      if (same) same.push(index);
      else byTree.set(commit.tree, [index]);
    }
  });

  const result = new Map<number, number[]>();
  for (const ref of refs) {
    if (ref.kind !== 'branch') continue;
    const tip = indexOf.get(ref.target);
    const tree = tip === undefined ? undefined : ordered[tip]?.tree;
    if (tip === undefined || tree === undefined || hasChild.has(tip)) continue;
    const tipTime = (ordered[tip] as RawCommit).committerTime;
    const squash = byTree
      .get(tree)
      ?.find((at) => at > tip && (ordered[at] as RawCommit).committerTime >= tipTime);
    if (squash === undefined) continue;
    const tips = result.get(squash);
    if (tips) tips.push(tip);
    else result.set(squash, [tip]);
  }
  return result;
}

export function layout(input: LayoutInput): Snapshot {
  const ordered = topologicalOrder(input.commits);
  const indexOf = new Map<string, number>();
  ordered.forEach((commit, index) => indexOf.set(commit.hash, index));

  const assigned = assignLines(ordered, input.refs, input.head);
  const { laneOfLine, lanes } = assignLanes(assigned.lines);
  const lines: Line[] = assigned.lines.map((line) => ({
    id: line.id,
    branch: line.branch,
    kind: line.kind,
    colorKey: line.colorKey,
    lane: laneOfLine[line.id] as number,
  }));

  // The commit repeated on the lane of develop goes right after the real one (FR-015).
  const developLine = assigned.lines.find(
    (line) => line.kind === 'develop' && line.branch === 'develop',
  );
  const ghostAt = developLine ? assigned.developGhostAt : null;

  const commits: Commit[] = [];
  const positionOf = new Array<number>(ordered.length);
  ordered.forEach((raw, index) => {
    const lineId = assigned.lineOfCommit[index] as number;
    positionOf[index] = commits.length;
    const real: Commit = {
      hash: raw.hash,
      short: raw.short,
      parents: raw.parents,
      committerTime: raw.committerTime,
      subject: raw.subject,
      kind: raw.kind,
      x: index,
      lane: laneOfLine[lineId] as number,
      lineId,
      ghostOf: null,
    };
    commits.push(real);
    if (index === ghostAt && developLine) {
      commits.push({
        ...real,
        parents: [],
        kind: 'commit',
        lane: laneOfLine[developLine.id] as number,
        lineId: developLine.id,
        ghostOf: raw.hash,
      });
    }
  });

  // Integrations by squash: from the tip of a branch to the commit that carries its tree.
  const squashes = squashesOf(ordered, indexOf, input.refs);

  const edges: Edge[] = [];
  ordered.forEach((raw, index) => {
    raw.parents.forEach((parent, position) => {
      const to = indexOf.get(parent);
      if (to !== undefined) {
        edges.push({
          from: positionOf[index] as number,
          to: positionOf[to] as number,
          kind: position === 0 ? 'first' : 'merge',
          ghost: false,
        });
      }
    });
    for (const tip of squashes.get(index) ?? []) {
      edges.push({
        from: positionOf[index] as number,
        to: positionOf[tip] as number,
        kind: 'merge',
        ghost: false,
      });
    }
    if (index === ghostAt) {
      const real = positionOf[index] as number;
      edges.push({ from: real + 1, to: real, kind: 'first', ghost: true });
    }
  });

  return {
    commits,
    edges,
    lines,
    lanes,
    refs: input.refs,
    head: input.head,
    counts: {
      branches: input.refs.filter((ref) => ref.kind === 'branch').length,
      commits: ordered.length,
    },
    truncated: false,
  };
}

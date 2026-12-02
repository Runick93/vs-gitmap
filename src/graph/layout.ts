// Initial layout (US2): `x` is the topological rank (parents to the left of their children), one
// edge per parent, and one row per line of development as a provisional lane assignment that
// US3 replaces with own and shared lanes. A pure function of (commits, references, HEAD):
// it runs in the worker and is tested without VS Code. Must not import `vscode`.
import type {
  ColorKey,
  Commit,
  Edge,
  HeadInfo,
  Lane,
  Line,
  LineKind,
  RawCommit,
  Ref,
  Snapshot,
} from '../shared/types';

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

function kindOf(name: string): LineKind {
  if (name === 'main' || name === 'master') return 'main';
  if (name === 'develop') return 'develop';
  if (/^feature\//i.test(name)) return 'feature';
  if (/^(?:hotfix|bugfix|fix)\//i.test(name)) return 'fix';
  return 'other';
}

const COLOR_OF_KIND: Record<LineKind, ColorKey> = {
  main: 'blue',
  develop: 'green',
  feature: 'yellow',
  fix: 'red',
  other: 'violet',
  head: 'pink',
  unnamed: 'grey',
};

/** main or master, then develop, then the others in alphabetical order. */
function branchPriority(a: Ref, b: Ref): number {
  const rank = (name: string): number =>
    name === 'main' ? 0 : name === 'master' ? 1 : name === 'develop' ? 2 : 3;
  return rank(a.name) - rank(b.name) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}

export function layout(input: LayoutInput): Snapshot {
  const ordered = topologicalOrder(input.commits);
  const indexOf = new Map<string, number>();
  ordered.forEach((commit, index) => indexOf.set(commit.hash, index));

  // Lines: the commits of each branch along its first parents, main first.
  const lineOfCommit = new Int32Array(ordered.length).fill(-1);
  const lines: Line[] = [];
  const lanes: Lane[] = [];

  const claim = (
    tip: string,
    branch: string | null,
    kind: LineKind,
    label: string | null,
  ): void => {
    const start = indexOf.get(tip);
    if (start === undefined || lineOfCommit[start] !== -1) return;
    const id = lines.length;
    for (
      let at: number | undefined = start;
      at !== undefined && lineOfCommit[at] === -1;
      at = indexOf.get((ordered[at] as RawCommit).parents[0] ?? '')
    ) {
      lineOfCommit[at] = id;
    }
    lines.push({ id, branch, kind, colorKey: COLOR_OF_KIND[kind], lane: id });
    lanes.push({ index: id, own: kind !== 'unnamed', label });
  };

  const branches = input.refs.filter((ref) => ref.kind === 'branch').sort(branchPriority);
  for (const branch of branches)
    claim(branch.target, branch.name, kindOf(branch.name), branch.name);
  if (input.head?.detached) claim(input.head.target, null, 'head', 'HEAD');
  // Commits that no branch claims (merged and deleted branches), newest first.
  for (let i = ordered.length - 1; i >= 0; i--) {
    if (lineOfCommit[i] === -1) claim((ordered[i] as RawCommit).hash, null, 'unnamed', null);
  }

  const commits: Commit[] = ordered.map((raw, index) => {
    const lineId = lineOfCommit[index] as number;
    return {
      hash: raw.hash,
      short: raw.short,
      parents: raw.parents,
      committerTime: raw.committerTime,
      subject: raw.subject,
      kind: raw.kind,
      x: index,
      lane: (lines[lineId] as Line).lane,
      lineId,
      ghostOf: null,
    };
  });

  const edges: Edge[] = [];
  ordered.forEach((raw, from) => {
    raw.parents.forEach((parent, position) => {
      const to = indexOf.get(parent);
      if (to !== undefined) {
        edges.push({ from, to, kind: position === 0 ? 'first' : 'merge', ghost: false });
      }
    });
  });

  return {
    commits,
    edges,
    lines,
    lanes,
    refs: input.refs,
    head: input.head,
    counts: { branches: branches.length, commits: commits.length },
    truncated: false,
  };
}

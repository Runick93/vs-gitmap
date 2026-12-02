// Assignment of commits to lines of development (FR-015, research R4). A line is a run of
// commits along first parents. Branches are walked in order of priority and a commit goes to the
// first line that reaches it. Pure; must not import `vscode`.
import type { ColorKey, HeadInfo, LineKind, RawCommit, Ref } from '../shared/types';
import { colorFor, compareBranchNames, lineKindOf } from './branch-kind';

export interface AssignedLine {
  id: number;
  /** Null for the segments of develop and the lines without a branch. */
  branch: string | null;
  kind: LineKind;
  colorKey: ColorKey;
  /** Whether the line has a lane of its own. */
  own: boolean;
  /** Name written at the end of an own lane. */
  label: string | null;
  /** First and last position (in the oldest-first order) the line needs in its lane. */
  spanStart: number;
  spanEnd: number;
}

export interface LineAssignment {
  lines: AssignedLine[];
  /** Id of the line of every commit, in the order of the input. */
  lineOfCommit: number[];
  /** Position of the commit that repeats on the lane of develop (its tip is on main), or null. */
  developGhostAt: number | null;
}

const DEVELOP_MERGE = [
  /^Merge pull request #\d+ from [^/\s]+\/develop(?:\s|$)/,
  /^Merge branch 'develop'(?:\s|$)/,
  /^Merge remote-tracking branch '[^']*\/develop'(?:\s|$)/,
];

/** A merge whose title says that its second parent is develop (the three formats of FR-015). */
export function isDevelopMerge(commit: RawCommit): boolean {
  return commit.parents.length > 1 && DEVELOP_MERGE.some((pattern) => pattern.test(commit.subject));
}

/** The branch HEAD is on or, with a detached HEAD, the one whose tip is the most recent. */
function priorityBranch(
  branches: readonly Ref[],
  head: HeadInfo | null,
  tipTime: (ref: Ref) => number,
): string | null {
  if (!head || branches.length === 0) return null;
  if (!head.detached) {
    return head.branch !== undefined && branches.some((b) => b.name === head.branch)
      ? head.branch
      : null;
  }
  let best: Ref | null = null;
  for (const ref of branches) {
    if (
      !best ||
      tipTime(ref) > tipTime(best) ||
      (tipTime(ref) === tipTime(best) && ref.name < best.name)
    ) {
      best = ref;
    }
  }
  return best?.name ?? null;
}

/** `oldestFirst` has every parent before its children. */
export function assignLines(
  oldestFirst: readonly RawCommit[],
  refs: readonly Ref[],
  head: HeadInfo | null,
): LineAssignment {
  const indexOf = new Map<string, number>();
  oldestFirst.forEach((commit, index) => indexOf.set(commit.hash, index));
  const lineOfCommit = new Array<number>(oldestFirst.length).fill(-1);
  const lines: AssignedLine[] = [];
  let ordinal = 0;
  let developGhostAt: number | null = null;

  const parentIndex = (index: number, position = 0): number | undefined => {
    const parent = (oldestFirst[index] as RawCommit).parents[position];
    return parent === undefined ? undefined : indexOf.get(parent);
  };

  const create = (
    branch: string | null,
    kind: LineKind,
    own: boolean,
    label: string | null,
  ): AssignedLine => {
    const shares = kind === 'other' || kind === 'head' || kind === 'unnamed';
    const line: AssignedLine = {
      id: lines.length,
      branch,
      kind,
      colorKey: colorFor(kind, shares ? ordinal++ : 0),
      own,
      label: own ? label : null,
      spanStart: 0,
      spanEnd: 0,
    };
    lines.push(line);
    return line;
  };

  /** Takes the commits from `start` along first parents until one that already has a line. */
  const claim = (start: number | undefined, line: AssignedLine): void => {
    for (let at = start; at !== undefined && lineOfCommit[at] === -1; at = parentIndex(at)) {
      lineOfCommit[at] = line.id;
    }
  };

  const branches = refs.filter((ref) => ref.kind === 'branch');
  const tipOf = (ref: Ref): number | undefined => indexOf.get(ref.target);
  const tipTime = (ref: Ref): number => {
    const index = tipOf(ref);
    return index === undefined ? 0 : (oldestFirst[index] as RawCommit).committerTime;
  };
  const byName = [...branches].sort((a, b) => compareBranchNames(a.name, b.name));
  const priority = priorityBranch(branches, head, tipTime);

  // 1. main and master.
  for (const ref of byName.filter((b) => lineKindOf(b.name) === 'main')) {
    const tip = tipOf(ref);
    if (tip !== undefined && lineOfCommit[tip] === -1) {
      claim(tip, create(ref.name, 'main', true, ref.name));
    }
  }

  // 2. develop: its own commits, and the segments that a merge says are develop's.
  const develop = byName.find((b) => b.name === 'develop');
  if (develop) {
    const tip = tipOf(develop);
    if (tip !== undefined) {
      const owner = lineOfCommit[tip] === -1 ? undefined : lines[lineOfCommit[tip] as number];
      if (!owner) {
        claim(tip, create('develop', 'develop', true, 'develop'));
      } else if (owner.kind === 'main') {
        // The tip is on the line of main: the commit is repeated on the lane of develop.
        create('develop', 'develop', true, 'develop');
        developGhostAt = tip;
      }
    }
  }
  for (let index = oldestFirst.length - 1; index >= 0; index--) {
    if (!isDevelopMerge(oldestFirst[index] as RawCommit)) continue;
    const second = parentIndex(index, 1);
    if (second !== undefined && lineOfCommit[second] === -1) {
      claim(second, create(null, 'develop', true, 'develop'));
    }
  }

  // 3. The other branches. Without main, master or develop, the priority branch goes first.
  const hasTrunk = byName.some((b) => lineKindOf(b.name) === 'main' || b.name === 'develop');
  const rest = byName.filter((b) => lineKindOf(b.name) !== 'main' && b.name !== 'develop');
  if (!hasTrunk && priority !== null) {
    rest.sort((a, b) => (a.name === priority ? -1 : b.name === priority ? 1 : 0));
  }
  for (const ref of rest) {
    const tip = tipOf(ref);
    if (tip !== undefined && lineOfCommit[tip] === -1) {
      claim(tip, create(ref.name, lineKindOf(ref.name), ref.name === priority, ref.name));
    }
  }

  // 4. A detached HEAD that no branch reaches.
  if (head?.detached) {
    const tip = indexOf.get(head.target);
    if (tip !== undefined && lineOfCommit[tip] === -1)
      claim(tip, create(null, 'head', true, 'HEAD'));
  }

  // 5. What is left: merged branches that no longer exist, newest first.
  for (let index = oldestFirst.length - 1; index >= 0; index--) {
    if (lineOfCommit[index] === -1) claim(index, create(null, 'unnamed', false, null));
  }

  // Spans: from the fork to the last commit or to the merge that integrates the line.
  const first = new Array<number>(lines.length).fill(Number.POSITIVE_INFINITY);
  const last = new Array<number>(lines.length).fill(-1);
  lineOfCommit.forEach((id, index) => {
    first[id] = Math.min(first[id] as number, index);
    last[id] = Math.max(last[id] as number, index);
  });
  const mergedAt = new Array<number>(lines.length).fill(-1);
  oldestFirst.forEach((commit, index) => {
    for (let position = 1; position < commit.parents.length; position++) {
      const parent = parentIndex(index, position);
      if (parent === undefined) continue;
      const id = lineOfCommit[parent] as number;
      if (id !== lineOfCommit[index]) mergedAt[id] = Math.max(mergedAt[id] as number, index);
    }
  });
  for (const line of lines) {
    const oldest = first[line.id] as number;
    if (!Number.isFinite(oldest)) {
      // A line with no commit of its own (develop at the tip of main).
      line.spanStart = line.spanEnd = developGhostAt ?? 0;
      continue;
    }
    const fork = parentIndex(oldest);
    line.spanStart = fork !== undefined && lineOfCommit[fork] !== line.id ? fork : oldest;
    line.spanEnd = Math.max(last[line.id] as number, mergedAt[line.id] as number);
  }

  return { lines, lineOfCommit, developGhostAt };
}

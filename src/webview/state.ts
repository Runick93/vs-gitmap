// The map in the webview: reassembly of the snapshot from its blocks (contracts/webview-protocol.md)
// and the indexes the drawing needs. Pure; does not touch the DOM.
import {
  validateViewState,
  decodeCommits,
  decodeEdges,
  type DecodedCommit,
  type SnapshotEndMessage,
  type SnapshotMessage,
} from '../shared/protocol';
import type { Edge, HeadInfo, Lane, Line, Ref, ViewState } from '../shared/types';
import type { Viewport } from './viewport';

export interface MapData {
  commits: DecodedCommit[];
  edges: Edge[];
  lines: Line[];
  lanes: Lane[];
  refs: Ref[];
  head: HeadInfo | null;
  counts: { branches: number; commits: number };
  /** `x` of every commit, ascending; what the culling searches. */
  ranks: number[];
  indexByHash: Map<string, number>;
  /** The repeated node of develop of a real commit, by the index of the real commit. */
  ghostByReal: Map<number, number>;
  /** References by the index of the commit they point to (references to unknown commits are left out). */
  refsByCommit: Map<number, Ref[]>;
  /** The line of each local branch, by the name of the branch. */
  lineByBranch: Map<string, Line>;
  /** The line each commit belongs to. */
  lineOfCommit: Line[];
  /** Last rank of each lane (where its name is written). */
  laneEnd: number[];
  /** The commit the view centres on: where HEAD points, or else the most recent commit (FR-023). */
  focusIndex: number;
  /** The view asks to be centred on HEAD (an update, FR-009). */
  recenterOnHead: boolean;
}

export class SnapshotAssembler {
  private commits: DecodedCommit[] = [];
  private edges: Edge[] = [];
  private nextSeq = 0;
  private started = false;
  private broken = false;

  /** Applies a block; false (and the load is discarded) when it is out of order. */
  apply(block: SnapshotMessage): boolean {
    if (block.first) {
      this.commits = [];
      this.edges = [];
      this.nextSeq = 0;
      this.started = true;
      this.broken = false;
    }
    if (!this.started || this.broken || block.seq !== this.nextSeq) {
      this.broken = true;
      return false;
    }
    // Spread is avoided: blocks are large and the stack is not.
    for (const commit of decodeCommits(block.commits)) this.commits.push(commit);
    for (const edge of decodeEdges(block.edges)) this.edges.push(edge);
    this.nextSeq++;
    return true;
  }

  /** The complete map, or null if the blocks were incomplete or point outside of the snapshot. */
  finish(end: SnapshotEndMessage): MapData | null {
    const { commits, edges } = this;
    const complete = this.started && !this.broken && end.seq === this.nextSeq - 1;
    this.started = false;
    if (!complete) return null;

    const total = commits.length;
    const inRange = (index: number, min: number): boolean => index >= min && index < total;
    for (const commit of commits) {
      if (!commit.parents.every((parent) => inRange(parent, -1)) || !inRange(commit.ghostOf, -1)) {
        return null;
      }
    }
    if (!edges.every((edge) => inRange(edge.from, 0) && inRange(edge.to, 0))) return null;

    const lineById = new Map(end.lines.map((line) => [line.id, line]));
    const fallbackLine: Line = { id: -1, branch: null, kind: 'unnamed', colorKey: 'grey', lane: 0 };
    const lineOfCommit = commits.map((commit) => lineById.get(commit.lineId) ?? fallbackLine);

    const lineByBranch = new Map<string, Line>();
    for (const line of end.lines) if (line.branch !== null) lineByBranch.set(line.branch, line);

    const indexByHash = new Map<string, number>();
    // A repeated node (ghostOf >= 0) has the hash of the real commit: the hash means the real one.
    const ghostOfReal = new Map<number, number>();
    commits.forEach((commit, index) => {
      if (commit.ghostOf === -1) indexByHash.set(commit.hash, index);
      else ghostOfReal.set(commit.ghostOf, index);
    });

    const refsByCommit = new Map<number, Ref[]>();
    for (const ref of end.refs) {
      let index = indexByHash.get(ref.target);
      if (index === undefined) continue;
      // The label of develop goes on its repeated node when there is one.
      if (ref.kind === 'branch' && lineByBranch.get(ref.name)?.kind === 'develop') {
        index = ghostOfReal.get(index) ?? index;
      }
      const list = refsByCommit.get(index);
      if (list) list.push(ref);
      else refsByCommit.set(index, [ref]);
    }

    const laneEnd: number[] = new Array<number>(end.lanes.length).fill(0);
    for (const commit of commits) {
      if (commit.lane < laneEnd.length)
        laneEnd[commit.lane] = Math.max(laneEnd[commit.lane] ?? 0, commit.x);
    }

    return {
      commits,
      edges,
      lines: end.lines,
      lanes: end.lanes,
      refs: end.refs,
      head: end.head,
      counts: end.counts,
      ranks: commits.map((commit) => commit.x),
      indexByHash,
      ghostByReal: ghostOfReal,
      refsByCommit,
      lineByBranch,
      lineOfCommit,
      laneEnd,
      focusIndex: focusIndex(commits, end.head, indexByHash),
      recenterOnHead: end.recenterOnHead,
    };
  }
}

function focusIndex(
  commits: readonly DecodedCommit[],
  head: HeadInfo | null,
  indexByHash: ReadonlyMap<string, number>,
): number {
  const atHead = head ? indexByHash.get(head.target) : undefined;
  if (atHead !== undefined) return atHead;
  // The most recent commit: the latest committer date and, on a tie, the rightmost one.
  let best = -1;
  commits.forEach((commit, index) => {
    if (commit.ghostOf !== -1) return;
    const current = best === -1 ? undefined : commits[best];
    if (
      !current ||
      commit.time > current.time ||
      (commit.time === current.time && commit.x >= current.x)
    ) {
      best = index;
    }
  });
  return best;
}

/** The state to save: the zoom and the pan, over what was already saved (FR-009). */
export function viewToState(
  repoKey: string,
  view: Viewport,
  previous: ViewState | null,
  selected: string | null = previous?.selected ?? null,
  filters?: { hiddenBranches: readonly string[]; search: string },
): ViewState {
  return {
    hiddenBranches: [],
    search: '',
    ...previous,
    ...(filters ? { hiddenBranches: [...filters.hiddenBranches], search: filters.search } : {}),
    selected,
    repoKey,
    zoom: view.zoom,
    panX: view.panX,
    panY: view.panY,
  };
}

/** The view saved for this repository, or null if there is none, it is damaged or it is another one's. */
export function loadSavedView(raw: unknown, repoKey: string): Viewport | null {
  const state = validateViewState(raw);
  return state && state.repoKey === repoKey
    ? { zoom: state.zoom, panX: state.panX, panY: state.panY }
    : null;
}

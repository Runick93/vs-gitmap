// A small map for the unit tests of the webview, built through the real assembler.
import { encodeCommits, encodeEdges } from '../../../src/shared/protocol';
import type { Commit, CommitKind, Edge, Lane, Line, Ref } from '../../../src/shared/types';
import { SnapshotAssembler, type MapData } from '../../../src/webview/state';

export interface FixtureCommit {
  hash: string;
  x: number;
  lane: number;
  subject?: string;
  kind?: CommitKind;
  /** Hash of the real commit this one repeats (the ghost node of develop). */
  ghostOf?: string;
  /** Hashes of the parents. */
  parents?: string[];
  /** The line it belongs to (0 by default). */
  lineId?: number;
  /** Committer date (seconds); later commits are newer by default. */
  time?: number;
}

export interface FixtureOptions {
  lanes?: Lane[];
  refs?: Ref[];
  edges?: Edge[];
}

export const fullHash = (n: number): string => n.toString(16).padStart(40, '0');

export function mapOf(
  commits: FixtureCommit[],
  lines?: Line[],
  options: FixtureOptions = {},
): MapData {
  const full: Commit[] = commits.map((commit, index) => ({
    hash: commit.hash,
    short: commit.hash.slice(0, 7),
    parents: commit.parents ?? [],
    committerTime: commit.time ?? 1_700_000_000 + index,
    subject: commit.subject ?? `commit ${index}`,
    kind: commit.kind ?? 'commit',
    x: commit.x,
    lane: commit.lane,
    lineId: commit.lineId ?? 0,
    ghostOf: commit.ghostOf ?? null,
  }));
  // A repeated node has the hash of the real commit: only the real one is looked up by hash.
  const indexOf = new Map<string, number>();
  full.forEach((commit, index) => {
    if (commit.ghostOf === null) indexOf.set(commit.hash, index);
  });
  const assembler = new SnapshotAssembler();
  assembler.apply({
    type: 'snapshot',
    seq: 0,
    first: true,
    commits: encodeCommits(full, indexOf),
    edges: encodeEdges(options.edges ?? []),
  });
  const laneCount = Math.max(0, ...commits.map((commit) => commit.lane)) + 1;
  const map = assembler.finish({
    type: 'snapshotEnd',
    seq: 0,
    lines: lines ?? [{ id: 0, branch: 'main', kind: 'main', colorKey: 'blue', lane: 0 }],
    lanes:
      options.lanes ??
      Array.from({ length: laneCount }, (_, index) => ({ index, own: true, label: null })),
    refs: options.refs ?? [],
    head: null,
    counts: { branches: 1, commits: commits.length },
    recenterOnHead: false,
  });
  if (!map) throw new Error('the fixture map is not valid');
  return map;
}

// A small map for the unit tests of the webview, built through the real assembler.
import { encodeCommits, encodeEdges } from '../../../src/shared/protocol';
import type { Commit, CommitKind, Line } from '../../../src/shared/types';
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
}

export const fullHash = (n: number): string => n.toString(16).padStart(40, '0');

export function mapOf(commits: FixtureCommit[], lines?: Line[]): MapData {
  const full: Commit[] = commits.map((commit, index) => ({
    hash: commit.hash,
    short: commit.hash.slice(0, 7),
    parents: commit.parents ?? [],
    committerTime: 1_700_000_000 + index,
    subject: commit.subject ?? `commit ${index}`,
    kind: commit.kind ?? 'commit',
    x: commit.x,
    lane: commit.lane,
    lineId: 0,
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
    edges: encodeEdges([]),
  });
  const laneCount = Math.max(0, ...commits.map((commit) => commit.lane)) + 1;
  const map = assembler.finish({
    type: 'snapshotEnd',
    seq: 0,
    lines: lines ?? [{ id: 0, branch: 'main', kind: 'main', colorKey: 'blue', lane: 0 }],
    lanes: Array.from({ length: laneCount }, (_, index) => ({ index, own: true, label: null })),
    refs: [],
    head: null,
    counts: { branches: 1, commits: commits.length },
    recenterOnHead: false,
  });
  if (!map) throw new Error('the fixture map is not valid');
  return map;
}

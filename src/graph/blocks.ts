// Splits a snapshot into the columnar blocks of the protocol (contracts/webview-protocol.md):
// `snapshot` messages of at most 5,000 commits and the closing `snapshotEnd`.
// Indexes in the blocks are relative to the whole snapshot. Must not import `vscode`.
import {
  MAX_COMMITS_PER_BLOCK,
  encodeCommits,
  encodeEdges,
  type SnapshotEndMessage,
  type SnapshotMessage,
} from '../shared/protocol';
import type { Snapshot } from '../shared/types';

export function snapshotToMessages(
  snapshot: Snapshot,
  blockSize: number = MAX_COMMITS_PER_BLOCK,
  recenterOnHead = false,
): { blocks: SnapshotMessage[]; end: SnapshotEndMessage } {
  const total = snapshot.commits.length;
  // A repeated node has the hash of the real commit: indexes always point to the real one.
  const indexOf = new Map<string, number>();
  snapshot.commits.forEach((commit, index) => {
    if (commit.ghostOf === null) indexOf.set(commit.hash, index);
  });
  const blocks: SnapshotMessage[] = [];

  // Edges come ordered by their child, so each block takes the next run of them.
  let edgeAt = 0;
  for (let start = 0; start === 0 || start < total; start += blockSize) {
    const end = Math.min(start + blockSize, total);
    const edgeStart = edgeAt;
    while (edgeAt < snapshot.edges.length && (snapshot.edges[edgeAt]?.from ?? 0) < end) edgeAt++;
    blocks.push({
      type: 'snapshot',
      seq: blocks.length,
      first: start === 0,
      commits: encodeCommits(snapshot.commits.slice(start, end), indexOf),
      edges: encodeEdges(snapshot.edges.slice(edgeStart, edgeAt)),
    });
  }

  return {
    blocks,
    end: {
      type: 'snapshotEnd',
      seq: blocks.length - 1,
      lines: snapshot.lines,
      lanes: snapshot.lanes,
      refs: snapshot.refs,
      head: snapshot.head,
      counts: snapshot.counts,
      recenterOnHead,
    },
  };
}

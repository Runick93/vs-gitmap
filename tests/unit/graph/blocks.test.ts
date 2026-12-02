// Splitting a snapshot into the columnar blocks of the protocol (T061).
import { describe, expect, it } from 'vitest';
import type { RawCommit } from '../../../src/shared/types';
import { layout } from '../../../src/graph/layout';
import { snapshotToMessages } from '../../../src/graph/blocks';
import {
  MAX_COMMITS_PER_BLOCK,
  decodeCommits,
  decodeEdges,
  parseExtensionMessage,
} from '../../../src/shared/protocol';

const h = (n: number): string => n.toString(16).padStart(40, '0');
const raw = (n: number, parents: number[]): RawCommit => ({
  hash: h(n),
  short: h(n).slice(0, 7),
  parents: parents.map(h),
  committerTime: n,
  subject: `commit ${n}`,
  kind: parents.length > 1 ? 'merge' : 'commit',
});

function history(count: number): RawCommit[] {
  const list: RawCommit[] = [];
  for (let n = 1; n <= count; n++) {
    list.push(raw(n, n === 1 ? [] : n % 7 === 0 && n > 3 ? [n - 1, n - 3] : [n - 1]));
  }
  return list.reverse();
}

const refs = (tip: number) => [
  { name: 'main', kind: 'branch' as const, target: h(tip), isHead: true },
];
const head = (tip: number) => ({ detached: false, branch: 'main', target: h(tip) });

describe('snapshotToMessages', () => {
  it('splits commits in blocks of the given size, in order, with the first one flagged', () => {
    const snapshot = layout({ commits: history(7), refs: refs(7), head: head(7) });
    const { blocks, end } = snapshotToMessages(snapshot, 3);
    expect(blocks.map((b) => b.commits.hash.length)).toEqual([3, 3, 1]);
    expect(blocks.map((b) => b.seq)).toEqual([0, 1, 2]);
    expect(blocks.map((b) => b.first)).toEqual([true, false, false]);
    expect(end.seq).toBe(2);
  });

  it('reassembles into the original commits and edges, with indexes of the whole snapshot', () => {
    const snapshot = layout({ commits: history(20), refs: refs(20), head: head(20) });
    const { blocks } = snapshotToMessages(snapshot, 6);
    const commits = blocks.flatMap((b) => decodeCommits(b.commits));
    const edges = blocks.flatMap((b) => decodeEdges(b.edges));
    expect(commits.map((c) => c.hash)).toEqual(snapshot.commits.map((c) => c.hash));
    expect([...edges].sort((a, b) => a.from - b.from || a.to - b.to)).toEqual(
      [...snapshot.edges].sort((a, b) => a.from - b.from || a.to - b.to),
    );
    // A parent in an earlier block is referenced by its index in the whole snapshot.
    const merge = snapshot.commits.findIndex((c) => c.parents.length > 1);
    expect(commits[merge]?.parents.every((p) => p >= 0 && p < merge)).toBe(true);
  });

  it('puts every edge in the block of its child commit', () => {
    const snapshot = layout({ commits: history(20), refs: refs(20), head: head(20) });
    const { blocks } = snapshotToMessages(snapshot, 6);
    let offset = 0;
    for (const block of blocks) {
      const size = block.commits.hash.length;
      for (const from of block.edges.from) {
        expect(from).toBeGreaterThanOrEqual(offset);
        expect(from).toBeLessThan(offset + size);
      }
      offset += size;
    }
  });

  it('produces messages the webview validator accepts, also with the largest block', () => {
    const snapshot = layout({
      commits: history(MAX_COMMITS_PER_BLOCK + 10),
      refs: refs(MAX_COMMITS_PER_BLOCK + 10),
      head: head(MAX_COMMITS_PER_BLOCK + 10),
    });
    const { blocks, end } = snapshotToMessages(snapshot);
    expect(blocks.map((b) => b.commits.hash.length)).toEqual([MAX_COMMITS_PER_BLOCK, 10]);
    for (const block of blocks) expect(parseExtensionMessage(block)).not.toBeNull();
    expect(parseExtensionMessage(end)).not.toBeNull();
  });

  it('closes with the lines, lanes, references, HEAD and counts', () => {
    const snapshot = layout({ commits: history(5), refs: refs(5), head: head(5) });
    const { end } = snapshotToMessages(snapshot);
    expect(end).toMatchObject({
      type: 'snapshotEnd',
      counts: { branches: 1, commits: 5 },
      head: head(5),
      recenterOnHead: false,
    });
    expect(end.lines).toEqual(snapshot.lines);
    expect(end.lanes).toEqual(snapshot.lanes);
    expect(end.refs).toEqual(snapshot.refs);
  });

  it('can ask the webview to recentre on HEAD (a refresh)', () => {
    const snapshot = layout({ commits: history(5), refs: refs(5), head: head(5) });
    expect(snapshotToMessages(snapshot, 5000, true).end.recenterOnHead).toBe(true);
  });

  it('never sends a snapshot without blocks', () => {
    const snapshot = layout({ commits: [], refs: [], head: null });
    const { blocks, end } = snapshotToMessages(snapshot);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.commits.hash).toEqual([]);
    expect(end.seq).toBe(0);
  });
});

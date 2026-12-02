// Reassembly of the snapshot in the webview (T062): blocks in order, replacement, validation.
import { describe, expect, it } from 'vitest';
import type { RawCommit } from '../../../src/shared/types';
import { snapshotToMessages } from '../../../src/graph/blocks';
import { layout } from '../../../src/graph/layout';
import { validateViewState } from '../../../src/shared/protocol';
import { SnapshotAssembler, loadSavedView, viewToState } from '../../../src/webview/state';

const h = (n: number): string => n.toString(16).padStart(40, '0');
const raw = (n: number, parents: number[], time = n): RawCommit => ({
  hash: h(n),
  short: h(n).slice(0, 7),
  parents: parents.map(h),
  committerTime: time,
  subject: `commit ${n}`,
  kind: parents.length > 1 ? 'merge' : 'commit',
});

function messages(count: number, blockSize: number, head = true) {
  const commits: RawCommit[] = [];
  for (let n = count; n >= 1; n--) {
    commits.push(raw(n, n === 1 ? [] : n % 5 === 0 ? [n - 1, n - 3] : [n - 1]));
  }
  const snapshot = layout({
    commits,
    refs: [
      { name: 'main', kind: 'branch', target: h(count), isHead: head },
      { name: 'v1', kind: 'tag', target: h(2), isHead: false },
      { name: 'gone', kind: 'branch', target: h(9999), isHead: false },
    ],
    head: head ? { detached: false, branch: 'main', target: h(count) } : null,
  });
  return snapshotToMessages(snapshot, blockSize);
}

type Block = ReturnType<typeof messages>['blocks'][number];

describe('SnapshotAssembler', () => {
  it('assembles the blocks into the whole map', () => {
    const { blocks, end } = messages(12, 5);
    const assembler = new SnapshotAssembler();
    for (const block of blocks) expect(assembler.apply(block)).toBe(true);
    const data = assembler.finish(end);
    expect(data).not.toBeNull();
    expect(data?.commits).toHaveLength(12);
    expect(data?.commits.map((c) => c.x)).toEqual(Array.from({ length: 12 }, (_, i) => i));
    expect(data?.ranks).toEqual(Array.from({ length: 12 }, (_, i) => i));
    expect(data?.counts).toEqual({ branches: 2, commits: 12 });
    expect(data?.edges.length).toBeGreaterThanOrEqual(11);
  });

  it('indexes the commits by hash and the references by commit', () => {
    const { blocks, end } = messages(6, 4);
    const assembler = new SnapshotAssembler();
    blocks.forEach((b) => assembler.apply(b));
    const data = assembler.finish(end);
    expect(data?.indexByHash.get(h(3))).toBe(2);
    expect(data?.refsByCommit.get(1)?.map((r) => r.name)).toEqual(['v1']);
    expect(data?.refsByCommit.get(5)?.map((r) => r.name)).toEqual(['main']);
    // A reference to a commit that is not in the map is left out.
    const named = [...(data?.refsByCommit.values() ?? [])].flat().map((r) => r.name);
    expect(named).not.toContain('gone');
  });

  it('replaces the previous snapshot when a block says it is the first', () => {
    const assembler = new SnapshotAssembler();
    const first = messages(6, 4);
    first.blocks.forEach((b) => assembler.apply(b));
    assembler.finish(first.end);
    const second = messages(9, 4);
    second.blocks.forEach((b) => assembler.apply(b));
    expect(assembler.finish(second.end)?.commits).toHaveLength(9);
  });

  it('refuses a block that skips a sequence number and discards the load', () => {
    const { blocks, end } = messages(12, 4);
    const assembler = new SnapshotAssembler();
    expect(assembler.apply(blocks[0] as Block)).toBe(true);
    expect(assembler.apply(blocks[2] as Block)).toBe(false);
    expect(assembler.finish(end)).toBeNull();
  });

  it('refuses a block that is not the first when there is nothing yet', () => {
    const { blocks } = messages(12, 4);
    expect(new SnapshotAssembler().apply(blocks[1] as Block)).toBe(false);
  });

  it('refuses an end that does not match the last block', () => {
    const { blocks, end } = messages(12, 4);
    const assembler = new SnapshotAssembler();
    blocks.slice(0, 2).forEach((b) => assembler.apply(b));
    expect(assembler.finish(end)).toBeNull();
  });

  it('refuses indexes that point outside of the snapshot', () => {
    const { blocks, end } = messages(8, 8);
    const block = structuredClone(blocks[0] as Block);
    block.commits.parents[3] = [500];
    const assembler = new SnapshotAssembler();
    assembler.apply(block);
    expect(assembler.finish(end)).toBeNull();

    const badEdge = structuredClone(blocks[0] as Block);
    badEdge.edges.to[0] = 9999;
    const other = new SnapshotAssembler();
    other.apply(badEdge);
    expect(other.finish(end)).toBeNull();
  });

  it('refuses a finish before any block', () => {
    expect(new SnapshotAssembler().finish(messages(3, 3).end)).toBeNull();
  });
});

describe('focus of the view (FR-023)', () => {
  it('is the commit HEAD points to', () => {
    const { blocks, end } = messages(8, 8);
    const assembler = new SnapshotAssembler();
    blocks.forEach((b) => assembler.apply(b));
    expect(assembler.finish(end)?.focusIndex).toBe(7);
  });

  it('is the most recent commit when there is no HEAD', () => {
    const { blocks, end } = messages(8, 8, false);
    const assembler = new SnapshotAssembler();
    blocks.forEach((b) => assembler.apply(b));
    expect(assembler.finish(end)?.focusIndex).toBe(7);
  });

  it('takes the rightmost of several commits with the same committer date', () => {
    const commits = [raw(3, [2], 50), raw(2, [1], 50), raw(1, [], 10)];
    const snapshot = layout({ commits, refs: [], head: null });
    const { blocks, end } = snapshotToMessages(snapshot);
    const assembler = new SnapshotAssembler();
    blocks.forEach((b) => assembler.apply(b));
    expect(assembler.finish(end)?.focusIndex).toBe(2);
  });

  it('prefers the commit with the latest committer date over the rightmost one', () => {
    const commits = [raw(3, [2], 20), raw(2, [1], 90), raw(1, [], 10)];
    const snapshot = layout({ commits, refs: [], head: null });
    const { blocks, end } = snapshotToMessages(snapshot);
    const assembler = new SnapshotAssembler();
    blocks.forEach((b) => assembler.apply(b));
    expect(assembler.finish(end)?.focusIndex).toBe(1);
  });
});

describe('the view saved in the state of the webview (FR-009, FR-011)', () => {
  const view = { zoom: 1.5, panX: -120.5, panY: 40 };

  it('keeps the zoom and the pan, and what else was in the state', () => {
    const state = viewToState('/repo', view, null);
    expect(state).toMatchObject({ repoKey: '/repo', zoom: 1.5, panX: -120.5, panY: 40 });
    const previous = { ...state, selected: 'a'.repeat(40), hiddenBranches: ['x'], search: 'fix' };
    expect(viewToState('/repo', { zoom: 2, panX: 1, panY: 2 }, previous)).toEqual({
      ...previous,
      zoom: 2,
      panX: 1,
      panY: 2,
    });
  });

  it('keeps the hidden branches and the search text (FR-009, FR-011)', () => {
    const state = viewToState('/repo', view, null, null, {
      hiddenBranches: ['feature/x'],
      search: 'a1b2c3d',
    });
    expect(state.hiddenBranches).toEqual(['feature/x']);
    expect(state.search).toBe('a1b2c3d');
    // What was saved comes back with the view of the same repository.
    expect(validateViewState(state)).toEqual(state);
  });

  it('is read back for the same repository', () => {
    expect(loadSavedView(viewToState('/repo', view, null), '/repo')).toEqual(view);
  });

  it('is not used for another repository', () => {
    expect(loadSavedView(viewToState('/repo', view, null), '/other')).toBeNull();
  });

  it('is ignored when it is missing or damaged', () => {
    expect(loadSavedView(undefined, '/repo')).toBeNull();
    expect(loadSavedView(null, '/repo')).toBeNull();
    expect(loadSavedView({ repoKey: '/repo', zoom: 99 }, '/repo')).toBeNull();
    expect(loadSavedView('state', '/repo')).toBeNull();
  });
});

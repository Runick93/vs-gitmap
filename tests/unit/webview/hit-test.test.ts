// Selection by click (FR-024, AC-33): which node is under the cursor, nothing on the empty
// background, the nodes of hidden branches left out, and the title shown when hovering.
import { describe, expect, it } from 'vitest';
import { HIT_RADIUS, worldX, worldY } from '../../../src/webview/geometry';
import { buildHitGrid, commitTitle, hitTest } from '../../../src/webview/hit-test';
import { fullHash, mapOf } from './map-fixture';

const A = fullHash(1);
const B = fullHash(2);
const C = fullHash(3);

const map = mapOf([
  { hash: A, x: 0, lane: 0, subject: 'First' },
  { hash: B, x: 1, lane: 0, subject: 'Second', parents: [A] },
  { hash: C, x: 1, lane: 1, subject: 'On another lane', parents: [A] },
]);
const grid = buildHitGrid(map);
const at = (index: number): { x: number; y: number } => {
  const commit = map.commits[index];
  if (!commit) throw new Error('no such commit');
  return { x: worldX(commit.x), y: worldY(commit.lane) };
};

describe('hitTest', () => {
  it('finds the node under the cursor (AC-33)', () => {
    expect(hitTest(grid, map, at(0))).toBe(0);
    expect(hitTest(grid, map, at(1))).toBe(1);
    expect(hitTest(grid, map, at(2))).toBe(2);
  });

  it('accepts a click near the node, within the hit radius', () => {
    const node = at(1);
    expect(hitTest(grid, map, { x: node.x + HIT_RADIUS - 1, y: node.y })).toBe(1);
    expect(hitTest(grid, map, { x: node.x, y: node.y - HIT_RADIUS + 1 })).toBe(1);
  });

  it('finds nothing on the empty background', () => {
    const node = at(1);
    expect(hitTest(grid, map, { x: node.x + HIT_RADIUS + 5, y: node.y })).toBe(-1);
    expect(hitTest(grid, map, { x: -5000, y: -5000 })).toBe(-1);
    expect(hitTest(grid, map, { x: worldX(40), y: worldY(0) })).toBe(-1);
  });

  it('chooses the nearest node when two are within reach', () => {
    const crowded = mapOf([
      { hash: A, x: 0, lane: 0 },
      { hash: B, x: 0.2, lane: 0 },
    ]);
    const crowdedGrid = buildHitGrid(crowded);
    const first = { x: worldX(0), y: worldY(0) };
    expect(hitTest(crowdedGrid, crowded, { x: first.x + 1, y: first.y })).toBe(0);
    expect(hitTest(crowdedGrid, crowded, { x: worldX(0.2) - 1, y: first.y })).toBe(1);
  });

  it('leaves out the nodes of hidden branches', () => {
    const hidden = (index: number): boolean => index === 1;
    expect(hitTest(grid, map, at(1), { hidden })).toBe(-1);
    expect(hitTest(grid, map, at(0), { hidden })).toBe(0);
  });

  it('finds the repeated node of develop as the node that was clicked', () => {
    const withGhost = mapOf([
      { hash: A, x: 0, lane: 0 },
      { hash: A, x: 0, lane: 2, ghostOf: A },
    ]);
    const ghostGrid = buildHitGrid(withGhost);
    expect(hitTest(ghostGrid, withGhost, { x: worldX(0), y: worldY(2) })).toBe(1);
    // Both nodes mean the same commit: the selection is told by hash.
    expect(withGhost.commits[1]?.hash).toBe(A);
  });

  it('works on an empty map', () => {
    const none = { commits: [] };
    expect(hitTest(buildHitGrid(none), none, { x: 0, y: 0 })).toBe(-1);
  });
});

describe('commitTitle (tooltip)', () => {
  it('is the title of the commit', () => {
    expect(commitTitle(map, 0)).toBe('First');
    expect(commitTitle(map, 2)).toBe('On another lane');
  });

  it('falls back to the short hash when the commit has no title', () => {
    const untitled = mapOf([{ hash: A, x: 0, lane: 0, subject: '' }]);
    expect(commitTitle(untitled, 0)).toBe(A.slice(0, 7));
  });

  it('is empty for an index that is not a commit', () => {
    expect(commitTitle(map, -1)).toBe('');
    expect(commitTitle(map, 99)).toBe('');
  });
});

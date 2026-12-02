// The branch under the cursor, for the tooltip (RF-48, AC-74).
import { describe, expect, it } from 'vitest';
import type { Edge, Lane, Line } from '../../../src/shared/types';
import { branchAt } from '../../../src/webview/branch-hit';
import { worldX, worldY } from '../../../src/webview/geometry';
import { computeVisibility } from '../../../src/webview/visibility';
import { fullHash, mapOf } from './map-fixture';

const MAIN: Line = { id: 0, branch: 'main', kind: 'main', colorKey: 'blue', lane: 0 };
const FEATURE: Line = { id: 1, branch: 'feature/x', kind: 'feature', colorKey: 'yellow', lane: 1 };
const MERGED: Line = { id: 2, branch: null, kind: 'unnamed', colorKey: 'grey', lane: 2 };
const LANES: Lane[] = [
  { index: 0, own: true, label: 'main' },
  { index: 1, own: true, label: 'feature/x' },
  { index: 2, own: false, label: null },
];
// main: 0 - 1 - 2 on lane 0; feature/x: 3 - 4 on lane 1; 5 on a line merged without a branch.
const COMMITS = [
  { hash: fullHash(1), x: 0, lane: 0, lineId: 0 },
  { hash: fullHash(2), x: 1, lane: 0, lineId: 0 },
  { hash: fullHash(3), x: 2, lane: 0, lineId: 0 },
  { hash: fullHash(4), x: 3, lane: 1, lineId: 1 },
  { hash: fullHash(5), x: 4, lane: 1, lineId: 1 },
  { hash: fullHash(6), x: 5, lane: 2, lineId: 2 },
];
const EDGES: Edge[] = [
  { from: 1, to: 0, kind: 'first', ghost: false },
  { from: 2, to: 1, kind: 'first', ghost: false },
  { from: 4, to: 3, kind: 'first', ghost: false },
  { from: 5, to: 4, kind: 'first', ghost: false },
];
const data = mapOf(COMMITS, [MAIN, FEATURE, MERGED], { lanes: LANES, edges: EDGES });
const middle = (a: number, b: number, lane: number): { x: number; y: number } => ({
  x: (worldX(a) + worldX(b)) / 2,
  y: worldY(lane),
});

describe('branchAt', () => {
  it('names the branch whose line is under the cursor, between two commits', () => {
    expect(branchAt(data, middle(0, 1, 0), 1, null)).toBe('main');
    expect(branchAt(data, middle(3, 4, 1), 1, null)).toBe('feature/x');
  });

  it('tolerates a few pixels of distance to the line, and no more', () => {
    const near = middle(0, 1, 0);
    expect(branchAt(data, { x: near.x, y: near.y + 5 }, 1, null)).toBe('main');
    expect(branchAt(data, { x: near.x, y: near.y + 30 }, 1, null)).toBeNull();
  });

  it('keeps the tolerance in screen pixels when zoomed out', () => {
    const near = middle(0, 1, 0);
    // At 25 % of zoom, 5 screen pixels are 20 world pixels.
    expect(branchAt(data, { x: near.x, y: near.y + 18 }, 0.25, null)).toBe('main');
  });

  it('says nothing over a line that has no branch', () => {
    expect(branchAt(data, { x: worldX(5), y: worldY(2) }, 1, null)).toBeNull();
  });

  it('says nothing over empty space', () => {
    expect(branchAt(data, { x: worldX(10), y: worldY(5) }, 1, null)).toBeNull();
  });

  it('says nothing over a branch that is hidden', () => {
    const hidden = computeVisibility(data, new Set(['feature/x']));
    expect(branchAt(data, middle(3, 4, 1), 1, hidden)).toBeNull();
    expect(branchAt(data, middle(0, 1, 0), 1, hidden)).toBe('main');
  });

  it('names develop over its segments that have no branch and over its repeated node', () => {
    const DEVELOP_SEGMENT: Line = {
      id: 0,
      branch: null,
      kind: 'develop',
      colorKey: 'green',
      lane: 0,
    };
    const DEVELOP: Line = { id: 1, branch: 'develop', kind: 'develop', colorKey: 'green', lane: 0 };
    const develop = mapOf(
      [
        { hash: fullHash(1), x: 0, lane: 0, lineId: 0 },
        { hash: fullHash(2), x: 1, lane: 0, lineId: 0 },
        { hash: fullHash(2), x: 2, lane: 0, lineId: 1, ghostOf: fullHash(2) },
      ],
      [DEVELOP_SEGMENT, DEVELOP],
      {
        lanes: [{ index: 0, own: true, label: 'develop' }],
        edges: [
          { from: 1, to: 0, kind: 'first', ghost: false },
          { from: 2, to: 1, kind: 'first', ghost: true },
        ],
      },
    );
    expect(branchAt(develop, middle(0, 1, 0), 1, null)).toBe('develop');
    expect(branchAt(develop, middle(1, 2, 0), 1, null)).toBe('develop');
  });

  it('follows the curve with which a line leaves its parent, not the straight segment', () => {
    // feature/x leaves main at commit 2 (x = 2) and its first commit is at x = 3 on lane 1.
    const curved = mapOf(
      [
        { hash: fullHash(1), x: 0, lane: 0, lineId: 0 },
        { hash: fullHash(2), x: 5, lane: 1, lineId: 1 },
      ],
      [MAIN, FEATURE],
      { lanes: LANES, edges: [{ from: 1, to: 0, kind: 'first', ghost: false }] },
    );
    const x1 = worldX(0);
    const y1 = worldY(0);
    const y2 = worldY(1);
    const reach = Math.min(84.4 * 0.9, worldX(5) - x1);
    // The point of the bezier curve at t = 0.25.
    const t = 0.25;
    const u = 1 - t;
    const bx =
      u ** 3 * x1 +
      3 * u * u * t * (x1 + reach / 2) +
      3 * u * t * t * (x1 + reach / 2) +
      t ** 3 * (x1 + reach);
    const by = u ** 3 * y1 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y2;
    expect(branchAt(curved, { x: bx, y: by }, 1, null)).toBe('feature/x');
    // Over the straight segment between the commits, away from the curve, there is nothing.
    const straight = { x: (x1 + worldX(5)) / 2, y: (y1 + y2) / 2 + 20 };
    expect(branchAt(curved, straight, 1, null)).toBeNull();
  });
});

// Hiding branches from the legend (FR-040, AC-54 to AC-57): which commits, edges, lanes and labels
// stay on the map. Nothing is moved: only what is drawn changes.
import { describe, expect, it } from 'vitest';
import type { Edge, Lane, Line, Ref } from '../../../src/shared/types';
import {
  computeVisibility,
  isEdgeVisible,
  keepSelection,
  type Visibility,
} from '../../../src/webview/visibility';
import { fullHash, mapOf } from './map-fixture';

const MAIN: Line = { id: 0, branch: 'main', kind: 'main', colorKey: 'blue', lane: 0 };
const DEVELOP: Line = { id: 1, branch: 'develop', kind: 'develop', colorKey: 'green', lane: 1 };
const FEATURE: Line = { id: 2, branch: 'feature/x', kind: 'feature', colorKey: 'yellow', lane: 2 };
const MERGED: Line = { id: 3, branch: null, kind: 'unnamed', colorKey: 'grey', lane: 2 };
const LINES = [MAIN, DEVELOP, FEATURE, MERGED];
const LANES: Lane[] = [
  { index: 0, own: true, label: 'main' },
  { index: 1, own: true, label: 'develop' },
  { index: 2, own: false, label: null },
];
const branch = (name: string, target: string): Ref => ({
  name,
  kind: 'branch',
  target,
  isHead: false,
});

// main: m1 <- m2 <- m3 (shared with develop); develop: d1; feature/x: f1 <- f2; a merged line: g1.
const m1 = fullHash(1);
const m2 = fullHash(2);
const m3 = fullHash(3);
const d1 = fullHash(4);
const f1 = fullHash(5);
const f2 = fullHash(6);
const g1 = fullHash(7);

// Node indexes: 0 m1, 1 m2, 2 m3, 3 m3 repeated on develop, 4 d1, 5 f1, 6 f2, 7 g1.
const COMMITS = [
  { hash: m1, x: 0, lane: 0, lineId: 0 },
  { hash: m2, x: 1, lane: 0, lineId: 0 },
  { hash: m3, x: 2, lane: 0, lineId: 0 },
  { hash: m3, x: 2, lane: 1, lineId: 1, ghostOf: m3 },
  { hash: d1, x: 3, lane: 1, lineId: 1 },
  { hash: f1, x: 4, lane: 2, lineId: 2 },
  { hash: f2, x: 5, lane: 2, lineId: 2 },
  { hash: g1, x: 6, lane: 2, lineId: 3 },
];
const EDGES: Edge[] = [
  { from: 1, to: 0, kind: 'first', ghost: false },
  { from: 2, to: 1, kind: 'first', ghost: false },
  { from: 3, to: 2, kind: 'first', ghost: true },
  { from: 4, to: 3, kind: 'first', ghost: false },
  { from: 6, to: 5, kind: 'first', ghost: false },
  { from: 5, to: 1, kind: 'first', ghost: false },
  { from: 7, to: 6, kind: 'merge', ghost: false },
];
const REFS: Ref[] = [
  branch('main', m3),
  branch('develop', m3),
  branch('feature/x', f2),
  branch('topic', m2),
];

const data = mapOf(COMMITS, LINES, { lanes: LANES, refs: REFS, edges: EDGES });
const visibility = (...hidden: string[]): Visibility => computeVisibility(data, new Set(hidden));
const shown = (vis: Visibility): number[] =>
  vis.commits.flatMap((visible, index) => (visible ? [index] : []));

describe('computeVisibility', () => {
  it('shows everything when nothing is hidden', () => {
    const vis = visibility();
    expect(shown(vis)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(vis.promoted.size).toBe(0);
    expect(vis.hiddenLanes.size).toBe(0);
    expect(data.edges.every((edge) => isEdgeVisible(vis, edge))).toBe(true);
  });

  it('hides the commits of a branch and the edges that reach them or leave them (AC-54)', () => {
    const vis = visibility('feature/x');
    expect(shown(vis)).toEqual([0, 1, 2, 3, 4, 7]);
    // f1 -> m2 leaves a hidden commit; g1 -> f2 reaches one; main and develop edges stay.
    const visibleEdges = data.edges.filter((edge) => isEdgeVisible(vis, edge));
    expect(visibleEdges).toEqual(EDGES.slice(0, 4));
  });

  it('shows the branch again when it is turned back on (AC-54)', () => {
    expect(shown(visibility())).toEqual(shown(computeVisibility(data, new Set())));
  });

  it('leaves the lines merged without a branch always visible', () => {
    expect(visibility('main', 'develop', 'feature/x').commits[7]).toBe(true);
  });

  it('fades the guide of an own lane, and not the shared row of a temporary branch', () => {
    expect([...visibility('main').hiddenLanes]).toEqual([0]);
    expect([...visibility('develop').hiddenLanes]).toEqual([1]);
    expect(visibility('feature/x').hiddenLanes.size).toBe(0);
  });

  it('hides only the label of a branch that has no line of its own', () => {
    const vis = visibility('topic');
    expect(shown(vis)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(vis.hiddenRefs.has('topic')).toBe(true);
  });

  describe('the commit repeated on the lane of develop', () => {
    it('hiding main leaves the repeated node, filled and with its hash (AC-56)', () => {
      const vis = visibility('main');
      expect(vis.commits[2]).toBe(false);
      expect(vis.commits[3]).toBe(true);
      expect(vis.promoted.has(3)).toBe(true);
      // The edge that joined it to the real commit is gone: one of its ends is hidden.
      expect(isEdgeVisible(vis, EDGES[2] as Edge)).toBe(false);
    });

    it('hiding develop removes its segments, the repeated node and its label (AC-57)', () => {
      const vis = visibility('develop');
      expect(vis.commits[2]).toBe(true);
      expect(vis.commits[3]).toBe(false);
      expect(vis.commits[4]).toBe(false);
      expect(vis.promoted.size).toBe(0);
      expect(isEdgeVisible(vis, EDGES[2] as Edge)).toBe(false);
      expect(vis.hiddenRefs.has('develop')).toBe(true);
    });

    it('is only gone when both branches are hidden', () => {
      const vis = visibility('main', 'develop');
      expect(vis.commits[2]).toBe(false);
      expect(vis.commits[3]).toBe(false);
      expect(vis.promoted.size).toBe(0);
    });
  });
});

describe('keepSelection', () => {
  it('keeps the selected node while it is visible and drops it when its branch is hidden (AC-55)', () => {
    expect(keepSelection(visibility(), 6)).toBe(6);
    expect(keepSelection(visibility('feature/x'), 6)).toBe(-1);
    expect(keepSelection(visibility('feature/x'), 1)).toBe(1);
  });

  it('has nothing to keep without a selection', () => {
    expect(keepSelection(visibility(), -1)).toBe(-1);
  });
});

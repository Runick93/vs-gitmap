// Culling by viewport (research R5): only what intersects the visible area is drawn.
import { describe, expect, it } from 'vitest';
import {
  edgeIntersects,
  laneRange,
  viewportBounds,
  visibleRange,
} from '../../../src/webview/culling';
import { LANE_GAP, MARGIN_X, MARGIN_Y, X_STEP } from '../../../src/webview/geometry';

const ranks = Array.from({ length: 1000 }, (_, i) => i);
const wx = (rank: number): number => MARGIN_X + rank * X_STEP;

describe('viewportBounds', () => {
  it('is the world rectangle that the area shows', () => {
    const bounds = viewportBounds({ zoom: 1, panX: 0, panY: 0 }, { width: 800, height: 400 });
    expect(bounds).toEqual({ minX: 0, maxX: 800, minY: 0, maxY: 400 });
  });

  it('shrinks with zoom and moves with the pan', () => {
    const bounds = viewportBounds({ zoom: 2, panX: -200, panY: -100 }, { width: 800, height: 400 });
    expect(bounds).toEqual({ minX: 100, maxX: 500, minY: 50, maxY: 250 });
  });

  it('grows when zooming out', () => {
    const bounds = viewportBounds({ zoom: 0.5, panX: 0, panY: 0 }, { width: 800, height: 400 });
    expect(bounds.maxX).toBe(1600);
    expect(bounds.maxY).toBe(800);
  });
});

describe('visibleRange', () => {
  it('finds the commits whose x is inside the bounds, by binary search', () => {
    const bounds = { minX: wx(100), maxX: wx(110), minY: 0, maxY: 1 };
    expect(visibleRange(ranks, bounds)).toEqual([100, 111]);
  });

  it('adds a margin on both sides', () => {
    const bounds = { minX: wx(100), maxX: wx(110), minY: 0, maxY: 1 };
    expect(visibleRange(ranks, bounds, 2 * X_STEP)).toEqual([98, 113]);
  });

  it('clamps to the data', () => {
    const everything = { minX: -1e9, maxX: 1e9, minY: 0, maxY: 1 };
    expect(visibleRange(ranks, everything)).toEqual([0, 1000]);
  });

  it('is empty when nothing is in view', () => {
    expect(visibleRange(ranks, { minX: wx(5000), maxX: wx(6000), minY: 0, maxY: 1 })).toEqual([
      1000, 1000,
    ]);
    expect(visibleRange(ranks, { minX: -9000, maxX: -8000, minY: 0, maxY: 1 })).toEqual([0, 0]);
  });

  it('is empty for no commits', () => {
    expect(visibleRange([], { minX: 0, maxX: 100, minY: 0, maxY: 1 })).toEqual([0, 0]);
  });

  it('handles repeated ranks (nodes that share an x)', () => {
    const repeated = [0, 1, 1, 1, 2, 3];
    const bounds = { minX: wx(1), maxX: wx(1), minY: 0, maxY: 1 };
    expect(visibleRange(repeated, bounds)).toEqual([1, 4]);
  });
});

describe('laneRange', () => {
  it('gives the lanes inside the bounds, with a margin', () => {
    const bounds = {
      minX: 0,
      maxX: 1,
      minY: MARGIN_Y + 2 * LANE_GAP,
      maxY: MARGIN_Y + 4 * LANE_GAP,
    };
    expect(laneRange(bounds, 0, 10)).toEqual([2, 4]);
    expect(laneRange(bounds, LANE_GAP, 10)).toEqual([1, 5]);
  });

  it('is clamped to the existing lanes', () => {
    const bounds = { minX: 0, maxX: 1, minY: -1e9, maxY: 1e9 };
    expect(laneRange(bounds, 0, 3)).toEqual([0, 2]);
  });
});

describe('edgeIntersects', () => {
  const view = { minX: wx(100), maxX: wx(110), minY: MARGIN_Y, maxY: MARGIN_Y + 2 * LANE_GAP };

  it('is true when an endpoint is in view', () => {
    expect(edgeIntersects(view, 99, 0, 101, 0)).toBe(true);
    expect(edgeIntersects(view, 109, 1, 150, 1)).toBe(true);
  });

  it('is true for a long edge that crosses the view with both endpoints outside', () => {
    expect(edgeIntersects(view, 10, 0, 500, 1)).toBe(true);
  });

  it('is false when the edge ends before or starts after the view', () => {
    expect(edgeIntersects(view, 10, 0, 90, 0)).toBe(false);
    expect(edgeIntersects(view, 120, 0, 200, 1)).toBe(false);
  });

  it('is false when the edge is above or below the view', () => {
    expect(edgeIntersects(view, 100, 8, 110, 9)).toBe(false);
  });

  it('accepts the endpoints in any order', () => {
    expect(edgeIntersects(view, 500, 1, 10, 0)).toBe(true);
  });

  it('takes a margin into account', () => {
    expect(edgeIntersects(view, 90, 0, 98, 0)).toBe(false);
    expect(edgeIntersects(view, 90, 0, 98, 0, 3 * X_STEP)).toBe(true);
  });
});

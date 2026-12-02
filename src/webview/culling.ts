// Culling by viewport (research R5): only what intersects the visible area is drawn.
import {
  LANE_GAP,
  MARGIN_X,
  MARGIN_Y,
  X_STEP,
  worldX,
  worldY,
  type Bounds,
  type Size,
} from './geometry';
import type { Viewport } from './viewport';

const EPSILON = 1e-6;

/** The rectangle of the world that the area shows. */
export function viewportBounds(view: Viewport, area: Size): Bounds {
  return {
    minX: (0 - view.panX) / view.zoom,
    maxX: (area.width - view.panX) / view.zoom,
    minY: (0 - view.panY) / view.zoom,
    maxY: (area.height - view.panY) / view.zoom,
  };
}

/** First index whose value is >= `value`. */
function lowerBound(values: ArrayLike<number>, value: number): number {
  let low = 0;
  let high = values.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((values[middle] as number) < value) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** First index whose value is > `value`. */
function upperBound(values: ArrayLike<number>, value: number): number {
  let low = 0;
  let high = values.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((values[middle] as number) <= value) low = middle + 1;
    else high = middle;
  }
  return low;
}

/**
 * Indexes `[start, end)` of the commits whose x is in the bounds (plus `margin` world pixels on
 * both sides). `ranks` is sorted ascending and may repeat values.
 */
export function visibleRange(
  ranks: ArrayLike<number>,
  bounds: Bounds,
  margin = 0,
): [number, number] {
  const minRank = (bounds.minX - margin - MARGIN_X) / X_STEP - EPSILON;
  const maxRank = (bounds.maxX + margin - MARGIN_X) / X_STEP + EPSILON;
  return [lowerBound(ranks, minRank), upperBound(ranks, maxRank)];
}

/** Lanes `[first, last]` (inclusive) in the bounds; empty (`last < first`) when there are none. */
export function laneRange(bounds: Bounds, margin: number, laneCount: number): [number, number] {
  const first = Math.max(0, Math.ceil((bounds.minY - margin - MARGIN_Y) / LANE_GAP - EPSILON));
  const last = Math.min(
    laneCount - 1,
    Math.floor((bounds.maxY + margin - MARGIN_Y) / LANE_GAP + EPSILON),
  );
  return [first, last];
}

/** Whether the box of an edge (its two endpoints) touches the bounds. */
export function edgeIntersects(
  bounds: Bounds,
  fromRank: number,
  fromLane: number,
  toRank: number,
  toLane: number,
  margin = 0,
): boolean {
  const minX = worldX(Math.min(fromRank, toRank));
  const maxX = worldX(Math.max(fromRank, toRank));
  const minY = worldY(Math.min(fromLane, toLane));
  const maxY = worldY(Math.max(fromLane, toLane));
  return (
    maxX >= bounds.minX - margin &&
    minX <= bounds.maxX + margin &&
    maxY >= bounds.minY - margin &&
    minY <= bounds.maxY + margin
  );
}

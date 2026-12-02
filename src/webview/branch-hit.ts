// The branch under the cursor, for the tooltip (RF-48). A branch is its line: the segments
// between a commit and its first parent. Commits are looked up before, by `hit-test.ts`.
import { X_STEP, worldX, worldY, type Point } from './geometry';
import type { MapData } from './state';
import { lineName } from './line-name';
import { isEdgeVisible, type Visibility } from './visibility';

/** How far from the line the cursor may be, in pixels of the screen. */
export const BRANCH_HIT_PX = 6;

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Pieces in which the curve of a line is measured. */
const CURVE_STEPS = 16;

/**
 * The points of the line as the renderer draws it: from the parent it leaves along a curve and
 * then runs along its lane; a repeated node is joined by a straight line.
 */
function linePoints(a: Point, b: Point, ghost: boolean): Point[] {
  if (ghost || a.y === b.y) return [a, b];
  const reach = Math.min(X_STEP * 0.9, Math.max(0, b.x - a.x));
  const points: Point[] = [];
  for (let step = 0; step <= CURVE_STEPS; step++) {
    const t = step / CURVE_STEPS;
    const u = 1 - t;
    // The bezier curve with controls (a.x + reach / 2, a.y) and (a.x + reach / 2, b.y).
    const x =
      u ** 3 * a.x +
      3 * u * u * t * (a.x + reach / 2) +
      3 * u * t * t * (a.x + reach / 2) +
      t ** 3 * (a.x + reach);
    const y = u ** 3 * a.y + 3 * u * u * t * a.y + 3 * u * t * t * b.y + t ** 3 * b.y;
    points.push({ x, y });
  }
  points.push(b);
  return points;
}

function distanceToLine(p: Point, points: Point[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 1; i < points.length; i++) {
    best = Math.min(best, distanceToSegment(p, points[i - 1] as Point, points[i] as Point));
  }
  return best;
}

/**
 * The name of the branch whose line passes within a few pixels of `point` (world coordinates),
 * or null over empty space, over a line that has no branch name, or over a hidden branch.
 */
export function branchAt(
  data: MapData,
  point: Point,
  zoom: number,
  visibility: Visibility | null,
): string | null {
  const reach = BRANCH_HIT_PX / zoom;
  let best: { name: string; distance: number } | null = null;
  for (const edge of data.edges) {
    // Only the line of a branch, not the integrations.
    if (edge.kind !== 'first') continue;
    if (visibility && !isEdgeVisible(visibility, edge)) continue;
    const child = data.commits[edge.from];
    const parent = data.commits[edge.to];
    const name = lineName(data, data.lineOfCommit[edge.from]);
    if (!child || !parent || !name) continue;
    const a = { x: worldX(parent.x), y: worldY(parent.lane) };
    const b = { x: worldX(child.x), y: worldY(child.lane) };
    // A cheap rejection before measuring.
    if (point.x < Math.min(a.x, b.x) - reach || point.x > Math.max(a.x, b.x) + reach) continue;
    if (point.y < Math.min(a.y, b.y) - reach || point.y > Math.max(a.y, b.y) + reach) continue;
    const distance = distanceToLine(point, linePoints(a, b, edge.ghost));
    if (distance <= reach && (best === null || distance < best.distance)) {
      best = { name, distance };
    }
  }
  return best ? best.name : null;
}

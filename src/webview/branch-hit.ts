// The branch under the cursor, for the tooltip (RF-48). A branch is its line: the segments
// between a commit and its first parent. Commits are looked up before, by `hit-test.ts`.
import { worldX, worldY, type Point } from './geometry';
import type { MapData } from './state';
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
    const line = data.lineOfCommit[edge.from];
    // The segments of develop that a merge reveals have no branch of their own, but are develop.
    const name = line?.branch ?? (line?.kind === 'develop' ? 'develop' : null);
    if (!child || !parent || !name) continue;
    const a = { x: worldX(parent.x), y: worldY(parent.lane) };
    const b = { x: worldX(child.x), y: worldY(child.lane) };
    // A cheap rejection before measuring.
    if (point.x < Math.min(a.x, b.x) - reach || point.x > Math.max(a.x, b.x) + reach) continue;
    if (point.y < Math.min(a.y, b.y) - reach || point.y > Math.max(a.y, b.y) + reach) continue;
    const distance = distanceToSegment(point, a, b);
    if (distance <= reach && (best === null || distance < best.distance)) {
      best = { name, distance };
    }
  }
  return best ? best.name : null;
}

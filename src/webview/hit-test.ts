// Which node of the map is under a point (FR-024): a spatial grid, so that a click does not
// look at every commit of a history of thousands.
import { HIT_RADIUS, worldX, worldY, type Point } from './geometry';
import type { MapData } from './state';

const CELL = 2 * HIT_RADIUS;

export interface HitGrid {
  cells: Map<string, number[]>;
}

const key = (cx: number, cy: number): string => `${cx},${cy}`;

/** Puts every node of the map in the cell of the world that holds it. */
export function buildHitGrid(data: Pick<MapData, 'commits'>): HitGrid {
  const cells = new Map<string, number[]>();
  data.commits.forEach((commit, index) => {
    const id = key(Math.floor(worldX(commit.x) / CELL), Math.floor(worldY(commit.lane) / CELL));
    const cell = cells.get(id);
    if (cell) cell.push(index);
    else cells.set(id, [index]);
  });
  return { cells };
}

export interface HitOptions {
  /** Reach of the click, in world units; the radius of a click at 100 % by default. */
  radius?: number;
  /** Nodes of hidden branches cannot be selected. */
  hidden?: (index: number) => boolean;
}

/** The index of the nearest node within reach of `point` (world coordinates), or -1. */
export function hitTest(
  grid: HitGrid,
  data: Pick<MapData, 'commits'>,
  point: Point,
  options: HitOptions = {},
): number {
  const radius = options.radius ?? HIT_RADIUS;
  const reach = Math.ceil(radius / CELL);
  const cx = Math.floor(point.x / CELL);
  const cy = Math.floor(point.y / CELL);
  let best = -1;
  let bestDistance = radius * radius;
  for (let dx = -reach; dx <= reach; dx++) {
    for (let dy = -reach; dy <= reach; dy++) {
      for (const index of grid.cells.get(key(cx + dx, cy + dy)) ?? []) {
        if (options.hidden?.(index)) continue;
        const commit = data.commits[index];
        if (!commit) continue;
        const distance = (worldX(commit.x) - point.x) ** 2 + (worldY(commit.lane) - point.y) ** 2;
        if (distance <= bestDistance) {
          best = index;
          bestDistance = distance;
        }
      }
    }
  }
  return best;
}

/** The text of the tooltip of a node, which is also what is announced when it is selected. */
export function commitTitle(data: Pick<MapData, 'commits'>, index: number): string {
  const commit = data.commits[index];
  if (!commit) return '';
  return commit.subject === '' ? commit.short : commit.subject;
}

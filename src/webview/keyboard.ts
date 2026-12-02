// Keyboard navigation of the map (FR-044, research R16). Pure; does not touch the DOM.
import type { Point, Size } from './geometry';
import type { MapData } from './state';
import type { Viewport } from './viewport';
import type { Visibility } from './visibility';

export type Arrow = 'left' | 'right' | 'up' | 'down';

const ARROWS: Record<string, Arrow> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

export function arrowOf(key: string): Arrow | null {
  return ARROWS[key] ?? null;
}

/** +1 to zoom in, -1 to zoom out, 0 for any other key; the shortcuts with modifiers are VS Code's. */
export function zoomKey(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}): 1 | -1 | 0 {
  if (event.ctrlKey || event.metaKey || event.altKey) return 0;
  if (event.key === '+' || event.key === '=') return 1;
  if (event.key === '-' || event.key === '−') return -1;
  return 0;
}

/**
 * The node the selection goes to when `arrow` is pressed on `from`, or `from` itself when there is
 * nowhere to go (left: the first parent; right: the closest child, the one with the lowest
 * position; up and down: the commit nearest in x of the next lane that has something to show, and
 * on a tie the most recent). With nothing selected, the first press selects HEAD.
 */
export function navigate(
  data: MapData,
  visibility: Visibility | null,
  from: number,
  arrow: Arrow,
): number {
  const shown = (index: number): boolean =>
    visibility === null || visibility.commits[index] === true;
  const node = data.commits[from];
  if (!node) return data.focusIndex;
  // A repeated node of develop stands for the real commit, which holds the parents.
  const real = node.ghostOf === -1 ? from : node.ghostOf;
  const commit = data.commits[real];
  if (!commit) return from;

  if (arrow === 'left') {
    const parent = commit.parents[0];
    return parent !== undefined && parent >= 0 && shown(parent) ? parent : from;
  }

  if (arrow === 'right') {
    let best = -1;
    data.commits.forEach((child, index) => {
      if (child.ghostOf !== -1 || !child.parents.includes(real) || !shown(index)) return;
      const current = best === -1 ? undefined : data.commits[best];
      if (!current || child.x < current.x) best = index;
    });
    return best === -1 ? from : best;
  }

  const step = arrow === 'up' ? -1 : 1;
  for (let lane = node.lane + step; lane >= 0 && lane < data.lanes.length; lane += step) {
    let best = -1;
    data.commits.forEach((other, index) => {
      if (other.lane !== lane || !shown(index)) return;
      const current = best === -1 ? undefined : data.commits[best];
      if (!current) {
        best = index;
        return;
      }
      const distance = Math.abs(other.x - node.x);
      const bestDistance = Math.abs(current.x - node.x);
      if (
        distance < bestDistance ||
        (distance === bestDistance &&
          (other.time > current.time || (other.time === current.time && other.x > current.x)))
      ) {
        best = index;
      }
    });
    if (best !== -1) return best;
  }
  return from;
}

/** The view panned the least that is needed for `point` (world) to be `margin` inside the area. */
export function scrollIntoView(view: Viewport, area: Size, point: Point, margin: number): Viewport {
  const adjust = (screen: number, size: number): number => {
    if (screen < margin) return margin - screen;
    if (screen > size - margin) return size - margin - screen;
    return 0;
  };
  const dx = adjust(point.x * view.zoom + view.panX, area.width);
  const dy = adjust(point.y * view.zoom + view.panY, area.height);
  return dx === 0 && dy === 0 ? view : { ...view, panX: view.panX + dx, panY: view.panY + dy };
}

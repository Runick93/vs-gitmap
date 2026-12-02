// Keyboard navigation of the map (FR-044, AC-64, research R16): the arrows move the selection to
// the parent, the child and the nearest commit of the next lane; + and - zoom; the selection is
// always kept in view.
import { describe, expect, it } from 'vitest';
import type { Line } from '../../../src/shared/types';
import { arrowOf, navigate, scrollIntoView, zoomKey } from '../../../src/webview/keyboard';
import { computeVisibility } from '../../../src/webview/visibility';
import { fullHash, mapOf } from './map-fixture';

const MAIN: Line = { id: 0, branch: 'main', kind: 'main', colorKey: 'blue', lane: 0 };
const FEATURE: Line = { id: 1, branch: 'feature/x', kind: 'feature', colorKey: 'yellow', lane: 1 };
const OTHER: Line = { id: 2, branch: 'other', kind: 'other', colorKey: 'red', lane: 2 };

const h = (n: number): string => fullHash(n);

// Node: lane (x)
//   0: main (0) <- 1: main (1) <- 2: main (4) <- 5: merge on main (6)
//   3: feature (2) <- 4: feature (5), over 1
//   6: other (3), over 0
const map = mapOf(
  [
    { hash: h(1), x: 0, lane: 0, lineId: 0 },
    { hash: h(2), x: 1, lane: 0, lineId: 0, parents: [h(1)] },
    { hash: h(3), x: 2, lane: 1, lineId: 1, parents: [h(2)] },
    { hash: h(7), x: 3, lane: 2, lineId: 2, parents: [h(1)] },
    { hash: h(4), x: 4, lane: 0, lineId: 0, parents: [h(2)] },
    { hash: h(5), x: 5, lane: 1, lineId: 1, parents: [h(3)] },
    { hash: h(6), x: 6, lane: 0, lineId: 0, kind: 'merge', parents: [h(4), h(5)] },
  ],
  [MAIN, FEATURE, OTHER],
);
const at = (n: number): number => map.indexByHash.get(h(n)) as number;

describe('arrowOf', () => {
  it('maps the arrow keys', () => {
    expect(arrowOf('ArrowLeft')).toBe('left');
    expect(arrowOf('ArrowRight')).toBe('right');
    expect(arrowOf('ArrowUp')).toBe('up');
    expect(arrowOf('ArrowDown')).toBe('down');
    expect(arrowOf('a')).toBeNull();
  });
});

describe('navigate', () => {
  it('goes to the first parent with the left arrow', () => {
    expect(navigate(map, null, at(4), 'left')).toBe(at(2));
    // The first parent of a merge, not the merged one.
    expect(navigate(map, null, at(6), 'left')).toBe(at(4));
  });

  it('goes to the closest child with the right arrow: the one with the lowest position', () => {
    // Commit 2 has two children: 3 (x 2) and 4 (x 4).
    expect(navigate(map, null, at(2), 'right')).toBe(at(3));
    expect(navigate(map, null, at(4), 'right')).toBe(at(6));
  });

  it('stays where it is on a commit without parent or without children', () => {
    expect(navigate(map, null, at(1), 'left')).toBe(at(1));
    expect(navigate(map, null, at(6), 'right')).toBe(at(6));
  });

  it('goes to the closest commit of the next lane with up and down', () => {
    // From commit 4 (lane 0, x 4) down: lane 1 has x 2 (distance 2) and x 5 (distance 1).
    expect(navigate(map, null, at(4), 'down')).toBe(at(5));
    // From commit 5 (lane 1, x 5) up: lane 0 has x 4 (1) and x 6 (1): the tie goes to the newest.
    expect(navigate(map, null, at(5), 'up')).toBe(at(6));
    // Nothing above the first lane.
    expect(navigate(map, null, at(1), 'up')).toBe(at(1));
  });

  it('skips a lane that has nothing to show (its branch is hidden)', () => {
    const vis = computeVisibility(map, new Set(['feature/x']));
    // From main (lane 0) down: lane 1 is hidden, so the closest commit of lane 2.
    expect(navigate(map, vis, at(1), 'down')).toBe(at(7));
  });

  it('never goes to a hidden commit', () => {
    const vis = computeVisibility(map, new Set(['feature/x']));
    expect(navigate(map, vis, at(2), 'right')).toBe(at(4));
  });

  it('starts from HEAD (or the most recent commit) when nothing is selected', () => {
    expect(navigate(map, null, -1, 'left')).toBe(map.focusIndex);
    expect(navigate(map, null, -1, 'down')).toBe(map.focusIndex);
  });
});

describe('zoomKey', () => {
  it('recognises + and - (and the keys of the numeric pad)', () => {
    expect(zoomKey({ key: '+', ctrlKey: false, metaKey: false, altKey: false })).toBe(1);
    expect(zoomKey({ key: '=', ctrlKey: false, metaKey: false, altKey: false })).toBe(1);
    expect(zoomKey({ key: '-', ctrlKey: false, metaKey: false, altKey: false })).toBe(-1);
    expect(zoomKey({ key: '−', ctrlKey: false, metaKey: false, altKey: false })).toBe(-1);
  });

  it('leaves the shortcuts with modifiers to VS Code', () => {
    expect(zoomKey({ key: '+', ctrlKey: true, metaKey: false, altKey: false })).toBe(0);
    expect(zoomKey({ key: '-', ctrlKey: false, metaKey: true, altKey: false })).toBe(0);
    expect(zoomKey({ key: 'a', ctrlKey: false, metaKey: false, altKey: false })).toBe(0);
  });
});

describe('scrollIntoView', () => {
  const area = { width: 800, height: 400 };

  it('leaves the view alone when the point is already in view', () => {
    const view = { zoom: 1, panX: 0, panY: 0 };
    expect(scrollIntoView(view, area, { x: 400, y: 200 }, 50)).toEqual(view);
  });

  it('pans the least that is needed to bring a point back into view', () => {
    const view = { zoom: 1, panX: 0, panY: 0 };
    // A point 1000 to the right ends 50 from the right edge of the area.
    const moved = scrollIntoView(view, area, { x: 1000, y: 200 }, 50);
    expect(moved.panX).toBe(-250);
    expect(moved.panY).toBe(0);
    expect(moved.zoom).toBe(1);
  });

  it('takes the zoom into account', () => {
    const view = { zoom: 2, panX: 0, panY: 0 };
    const moved = scrollIntoView(view, area, { x: -100, y: 100 }, 50);
    // At zoom 2 the point is at x = -200: it comes to 50 from the left edge.
    expect(moved.panX).toBe(250);
  });
});

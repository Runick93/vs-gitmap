// Viewport maths: transform, zoom limits (FR-021), centring and fitting (FR-023, FR-032).
import { describe, expect, it } from 'vitest';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  ZOOM_STEP,
  centerOn,
  clampZoom,
  fitView,
  resetView,
  screenToWorld,
  stepZoom,
  wheelFactor,
  worldToScreen,
  zoomAt,
} from '../../../src/webview/viewport';

const AREA = { width: 1000, height: 600 };

describe('transform', () => {
  it('round-trips between world and screen', () => {
    const view = { zoom: 1.7, panX: 33, panY: -12 };
    const p = { x: 412, y: 99 };
    const back = screenToWorld(view, worldToScreen(view, p));
    expect(back.x).toBeCloseTo(p.x, 9);
    expect(back.y).toBeCloseTo(p.y, 9);
  });
});

describe('zoom limits (FR-021)', () => {
  it('clamps between 10 % and 400 %', () => {
    expect(MIN_ZOOM).toBe(0.1);
    expect(MAX_ZOOM).toBe(4);
    expect(clampZoom(0.01)).toBe(0.1);
    expect(clampZoom(9)).toBe(4);
    expect(clampZoom(1.25)).toBe(1.25);
  });

  it('never leaves the limits through zoomAt', () => {
    let view = { zoom: 1, panX: 0, panY: 0 };
    for (let i = 0; i < 50; i++) view = zoomAt(view, 1.25, { x: 10, y: 10 });
    expect(view.zoom).toBe(4);
    for (let i = 0; i < 100; i++) view = zoomAt(view, 1 / 1.25, { x: 10, y: 10 });
    expect(view.zoom).toBe(0.1);
  });
});

describe('zoomAt keeps the point under the focus still (FR-020)', () => {
  it('for any focus', () => {
    const view = { zoom: 1, panX: 40, panY: 25 };
    for (const focus of [
      { x: 0, y: 0 },
      { x: 500, y: 300 },
      { x: 999, y: 10 },
    ]) {
      const before = screenToWorld(view, focus);
      const zoomed = zoomAt(view, 1.25, focus);
      const after = screenToWorld(zoomed, focus);
      expect(after.x).toBeCloseTo(before.x, 6);
      expect(after.y).toBeCloseTo(before.y, 6);
      expect(zoomed.zoom).toBeCloseTo(1.25, 9);
    }
  });
});

describe('centerOn', () => {
  it('puts the world point in the middle of the area', () => {
    const view = centerOn({ x: 5000, y: 200 }, AREA, 1);
    expect(worldToScreen(view, { x: 5000, y: 200 })).toEqual({ x: 500, y: 300 });
    expect(view.zoom).toBe(1);
  });

  it('works at another zoom', () => {
    const view = centerOn({ x: 5000, y: 200 }, AREA, 0.5);
    const screen = worldToScreen(view, { x: 5000, y: 200 });
    expect(screen.x).toBeCloseTo(500, 9);
    expect(screen.y).toBeCloseTo(300, 9);
  });
});

describe('fitView (FR-032)', () => {
  const focus = { x: 3000, y: 100 };

  it('shows a small map entirely, never above 100 %', () => {
    const view = fitView({ minX: 0, maxX: 400, minY: 0, maxY: 100 }, AREA, focus);
    expect(view.zoom).toBe(1);
    const topLeft = worldToScreen(view, { x: 0, y: 0 });
    const bottomRight = worldToScreen(view, { x: 400, y: 100 });
    expect(topLeft.x).toBeGreaterThanOrEqual(0);
    expect(bottomRight.x).toBeLessThanOrEqual(AREA.width);
    // centred
    expect((topLeft.x + bottomRight.x) / 2).toBeCloseTo(AREA.width / 2, 6);
  });

  it('shrinks a bigger map to fit the area', () => {
    const view = fitView({ minX: 0, maxX: 4000, minY: 0, maxY: 300 }, AREA, focus);
    expect(view.zoom).toBeLessThan(1);
    expect(view.zoom).toBeGreaterThanOrEqual(0.1);
    const right = worldToScreen(view, { x: 4000, y: 0 });
    expect(right.x).toBeLessThanOrEqual(AREA.width);
  });

  it('falls back to 10 % centred on the focus when it does not fit even at 10 %', () => {
    const view = fitView({ minX: 0, maxX: 100000, minY: 0, maxY: 300 }, AREA, focus);
    expect(view.zoom).toBe(0.1);
    const screen = worldToScreen(view, focus);
    expect(screen.x).toBeCloseTo(AREA.width / 2, 6);
    expect(screen.y).toBeCloseTo(AREA.height / 2, 6);
  });
});

describe('zoom steps of the buttons (FR-033, AC-48)', () => {
  it('multiply and divide the zoom by 1.25 around the centre of the area', () => {
    expect(ZOOM_STEP).toBe(1.25);
    const view = { zoom: 1, panX: 37, panY: -20 };
    const centre = { x: AREA.width / 2, y: AREA.height / 2 };
    const before = screenToWorld(view, centre);
    const closer = stepZoom(view, 1, AREA);
    expect(closer.zoom).toBeCloseTo(1.25, 9);
    expect(screenToWorld(closer, centre).x).toBeCloseTo(before.x, 6);
    expect(screenToWorld(closer, centre).y).toBeCloseTo(before.y, 6);
    expect(stepZoom(closer, -1, AREA).zoom).toBeCloseTo(1, 9);
  });

  it('stop at the limits', () => {
    expect(stepZoom({ zoom: 3.5, panX: 0, panY: 0 }, 1, AREA).zoom).toBe(4);
    expect(stepZoom({ zoom: 0.11, panX: 0, panY: 0 }, -1, AREA).zoom).toBe(0.1);
  });
});

describe('reset (FR-023, AC-32)', () => {
  it('goes back to 100 % with the focus in the middle of the area', () => {
    const focus = { x: 4200, y: 310 };
    const view = resetView(focus, AREA);
    expect(view.zoom).toBe(1);
    expect(worldToScreen(view, focus)).toEqual({ x: AREA.width / 2, y: AREA.height / 2 });
  });
});

describe('wheelFactor (FR-020)', () => {
  it('zooms in when the wheel goes up and out when it goes down', () => {
    expect(wheelFactor(-100, 0)).toBeGreaterThan(1);
    expect(wheelFactor(100, 0)).toBeLessThan(1);
    expect(wheelFactor(0, 0)).toBe(1);
  });

  it('undoes itself: the same turn in both directions is neutral', () => {
    expect(wheelFactor(-120, 0) * wheelFactor(120, 0)).toBeCloseTo(1, 9);
  });

  it('grows with the size of the turn, and lines count as more than pixels', () => {
    expect(wheelFactor(-200, 0)).toBeGreaterThan(wheelFactor(-100, 0));
    expect(wheelFactor(-3, 1)).toBeGreaterThan(wheelFactor(-3, 0));
  });

  it('caps one very large turn so a single event cannot jump across the whole range', () => {
    expect(wheelFactor(-1e6, 0)).toBeLessThanOrEqual(2);
    expect(wheelFactor(1e6, 0)).toBeGreaterThanOrEqual(0.5);
  });

  it('ignores a value that is not a number', () => {
    expect(wheelFactor(Number.NaN, 0)).toBe(1);
  });
});

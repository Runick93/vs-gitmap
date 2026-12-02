// Viewport maths: transform, zoom limits (FR-021), centring and fitting (FR-023, FR-032).
import { describe, expect, it } from 'vitest';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  centerOn,
  clampZoom,
  fitView,
  screenToWorld,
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

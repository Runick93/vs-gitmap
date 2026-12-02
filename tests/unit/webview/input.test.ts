// Mouse and keyboard input of the map (FR-020 to FR-023): wheel zoom around the cursor, pan with
// the right button and no context menu, and Ctrl+0 to reset (AC-29, AC-30, AC-31, AC-32).
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { attachInput } from '../../../src/webview/input';
import { MAX_ZOOM, MIN_ZOOM, screenToWorld, type Viewport } from '../../../src/webview/viewport';

let target: HTMLElement;
let view: Viewport;
let onReset: Mock<() => void>;
let detach: () => void;

function mount(): void {
  document.body.innerHTML = '<div id="area"></div>';
  target = document.getElementById('area') as HTMLElement;
  // The area starts at (10, 20) in the window.
  target.getBoundingClientRect = () =>
    ({
      left: 10,
      top: 20,
      right: 1010,
      bottom: 620,
      width: 1000,
      height: 600,
      x: 10,
      y: 20,
    }) as DOMRect;
  view = { zoom: 1, panX: 0, panY: 0 };
  onReset = vi.fn<() => void>();
  detach = attachInput(target, { getView: () => view, setView: (next) => (view = next), onReset });
}

beforeEach(() => {
  detach?.();
  mount();
});

function wheel(deltaY: number, clientX = 210, clientY = 120, deltaMode = 0): WheelEvent {
  const event = new WheelEvent('wheel', {
    deltaY,
    deltaMode,
    clientX,
    clientY,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}

function mouse(type: string, init: MouseEventInit, on: EventTarget = target): MouseEvent {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  on.dispatchEvent(event);
  return event;
}

describe('wheel zoom (AC-29, AC-30)', () => {
  it('zooms in when the wheel goes up, around the cursor, and does not scroll the page', () => {
    view = { zoom: 1, panX: 40, panY: 15 };
    // The cursor is at (210, 120) in the window, (200, 100) in the area.
    const cursor = { x: 200, y: 100 };
    const under = screenToWorld(view, cursor);
    const event = wheel(-100);
    expect(event.defaultPrevented).toBe(true);
    expect(view.zoom).toBeGreaterThan(1);
    const after = screenToWorld(view, cursor);
    expect(after.x).toBeCloseTo(under.x, 6);
    expect(after.y).toBeCloseTo(under.y, 6);
  });

  it('zooms out when the wheel goes down', () => {
    wheel(100);
    expect(view.zoom).toBeLessThan(1);
  });

  it('keeps the point under the cursor wherever the cursor is', () => {
    for (const [x, y] of [
      [10, 20],
      [510, 320],
      [1009, 619],
    ] as const) {
      view = { zoom: 0.7, panX: -30, panY: 12 };
      const under = screenToWorld(view, { x: x - 10, y: y - 20 });
      wheel(-240, x, y);
      const after = screenToWorld(view, { x: x - 10, y: y - 20 });
      expect(after.x).toBeCloseTo(under.x, 6);
      expect(after.y).toBeCloseTo(under.y, 6);
    }
  });

  it('stops at 10 % and at 400 % however long the wheel turns', () => {
    for (let i = 0; i < 400; i++) wheel(-120);
    expect(view.zoom).toBe(MAX_ZOOM);
    for (let i = 0; i < 800; i++) wheel(120);
    expect(view.zoom).toBe(MIN_ZOOM);
  });

  it('counts a turn measured in lines as bigger than one in pixels', () => {
    wheel(-3, 210, 120, 1);
    const byLines = view.zoom;
    view = { zoom: 1, panX: 0, panY: 0 };
    wheel(-3, 210, 120, 0);
    expect(byLines).toBeGreaterThan(view.zoom);
  });
});

describe('pan with the right button (AC-31)', () => {
  it('moves the map with the cursor while the right button is held', () => {
    mouse('mousedown', { button: 2, clientX: 100, clientY: 100 });
    mouse('mousemove', { clientX: 160, clientY: 130 }, window);
    expect(view).toMatchObject({ panX: 60, panY: 30 });
    mouse('mousemove', { clientX: 150, clientY: 90 }, window);
    expect(view).toMatchObject({ panX: 50, panY: -10 });
  });

  it('stops when the button is released, even outside of the area', () => {
    mouse('mousedown', { button: 2, clientX: 100, clientY: 100 });
    mouse('mouseup', { button: 2, clientX: 900, clientY: 900 }, window);
    mouse('mousemove', { clientX: 500, clientY: 500 }, window);
    expect(view).toMatchObject({ panX: 0, panY: 0 });
  });

  it('does not depend on the zoom: the map follows the cursor pixel by pixel', () => {
    view = { zoom: 2.5, panX: 5, panY: 5 };
    mouse('mousedown', { button: 2, clientX: 0, clientY: 0 });
    mouse('mousemove', { clientX: 20, clientY: -10 }, window);
    expect(view).toMatchObject({ zoom: 2.5, panX: 25, panY: -5 });
  });

  it('does not pan with the left or the middle button', () => {
    for (const button of [0, 1]) {
      mouse('mousedown', { button, clientX: 100, clientY: 100 });
      mouse('mousemove', { clientX: 200, clientY: 200 }, window);
      mouse('mouseup', { button, clientX: 200, clientY: 200 }, window);
    }
    expect(view).toMatchObject({ panX: 0, panY: 0 });
  });

  it('never shows the context menu', () => {
    expect(mouse('contextmenu', { button: 2 }).defaultPrevented).toBe(true);
    mouse('mousedown', { button: 2, clientX: 1, clientY: 1 });
    mouse('mousemove', { clientX: 50, clientY: 50 }, window);
    // Windows shows the menu when the button is released.
    expect(mouse('contextmenu', { button: 2 }).defaultPrevented).toBe(true);
  });
});

describe('Ctrl+0 (AC-32)', () => {
  function key(init: KeyboardEventInit): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  }

  it('resets with Ctrl+0 and with Cmd+0', () => {
    expect(key({ key: '0', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(key({ key: '0', metaKey: true }).defaultPrevented).toBe(true);
    expect(onReset).toHaveBeenCalledTimes(2);
  });

  it('does nothing with 0 alone or with other modifiers', () => {
    key({ key: '0' });
    key({ key: '0', ctrlKey: true, shiftKey: true });
    key({ key: '0', ctrlKey: true, altKey: true });
    key({ key: '1', ctrlKey: true });
    expect(onReset).not.toHaveBeenCalled();
  });
});

describe('detach', () => {
  it('stops listening', () => {
    detach();
    wheel(-100);
    mouse('mousedown', { button: 2, clientX: 0, clientY: 0 });
    mouse('mousemove', { clientX: 50, clientY: 50 }, window);
    expect(view).toEqual({ zoom: 1, panX: 0, panY: 0 });
    expect(mouse('contextmenu', { button: 2 }).defaultPrevented).toBe(false);
  });
});

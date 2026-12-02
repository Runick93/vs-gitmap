// The floating control of the map (FR-033, AC-48): zoom out, the zoom percentage, zoom in, reset.
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { buildFloatingControl, type FloatingControl } from '../../../src/webview/floating-control';

const SPANISH: Record<string, string> = {
  Zoom: 'Zoom',
  'Zoom out': 'Alejar',
  'Zoom in': 'Acercar',
  'Reset zoom and center on HEAD': 'Restablecer zoom y centrar en HEAD',
};
const t = (key: string): string => SPANISH[key] ?? key;

let control: FloatingControl;
let onZoomOut: Mock<() => void>;
let onZoomIn: Mock<() => void>;
let onReset: Mock<() => void>;

beforeEach(() => {
  onZoomOut = vi.fn<() => void>();
  onZoomIn = vi.fn<() => void>();
  onReset = vi.fn<() => void>();
  control = buildFloatingControl({ t, onZoomOut, onZoomIn, onReset });
  document.body.replaceChildren(control.element);
});

const button = (action: string): HTMLButtonElement =>
  control.element.querySelector(`button[data-action="${action}"]`) as HTMLButtonElement;
const percent = (): string => control.element.querySelector('.zoom-percent')?.textContent ?? '';

describe('floating control', () => {
  it('has a button to zoom out, one to zoom in and one to reset, all with an accessible name', () => {
    expect(button('zoom-out').getAttribute('aria-label')).toBe('Alejar');
    expect(button('zoom-in').getAttribute('aria-label')).toBe('Acercar');
    expect(button('reset').getAttribute('aria-label')).toBe('Restablecer zoom y centrar en HEAD');
    expect(control.element.getAttribute('role')).toBe('group');
    expect(control.element.getAttribute('aria-label')).toBe('Zoom');
  });

  it('calls back when a button is pressed', () => {
    button('zoom-out').click();
    button('zoom-in').click();
    button('reset').click();
    expect(onZoomOut).toHaveBeenCalledTimes(1);
    expect(onZoomIn).toHaveBeenCalledTimes(1);
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it.each([
    [1, '100 %'],
    [1.25, '125 %'],
    [1.25 * 1.25, '156 %'],
    [0.8, '80 %'],
    [0.1, '10 %'],
    [4, '400 %'],
  ])('shows a zoom of %f as %s', (zoom, text) => {
    control.update(zoom);
    expect(percent()).toBe(text);
  });

  it('disables zooming out at 10 % and zooming in at 400 %', () => {
    control.update(0.1);
    expect(button('zoom-out').disabled).toBe(true);
    expect(button('zoom-in').disabled).toBe(false);
    control.update(4);
    expect(button('zoom-in').disabled).toBe(true);
    expect(button('zoom-out').disabled).toBe(false);
    control.update(1);
    expect(button('zoom-in').disabled).toBe(false);
    expect(button('zoom-out').disabled).toBe(false);
  });

  it('announces the percentage to screen readers politely', () => {
    expect(control.element.querySelector('.zoom-percent')?.getAttribute('aria-live')).toBe(
      'polite',
    );
  });
});

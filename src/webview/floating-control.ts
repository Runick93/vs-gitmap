// The floating control of the map (FR-033): zoom out, the zoom percentage, zoom in and reset.
import { MAX_ZOOM, MIN_ZOOM } from './viewport';

export interface FloatingControlDeps {
  t(key: string): string;
  onZoomOut(): void;
  onZoomIn(): void;
  onReset(): void;
}

export interface FloatingControl {
  element: HTMLElement;
  /** Shows the current zoom and disables the buttons that cannot go further. */
  update(zoom: number): void;
}

function button(
  label: string,
  action: string,
  text: string,
  onClick: () => void,
): HTMLButtonElement {
  const node = document.createElement('button');
  node.type = 'button';
  node.className = 'floating-button';
  node.dataset.action = action;
  node.textContent = text;
  node.setAttribute('aria-label', label);
  node.title = label;
  node.addEventListener('click', onClick);
  return node;
}

export function buildFloatingControl(deps: FloatingControlDeps): FloatingControl {
  const { t } = deps;
  const element = document.createElement('div');
  element.className = 'floating';
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', t('Zoom'));

  const out = button(t('Zoom out'), 'zoom-out', '−', deps.onZoomOut);
  const percent = document.createElement('span');
  percent.className = 'zoom-percent';
  percent.setAttribute('aria-live', 'polite');
  const closer = button(t('Zoom in'), 'zoom-in', '+', deps.onZoomIn);
  const reset = button(t('Reset zoom and center on HEAD'), 'reset', '⟲', deps.onReset);
  element.append(out, percent, closer, reset);

  return {
    element,
    update(zoom: number): void {
      percent.textContent = `${Math.round(zoom * 100)} %`;
      out.disabled = zoom <= MIN_ZOOM + 1e-9;
      closer.disabled = zoom >= MAX_ZOOM - 1e-9;
    },
  };
}

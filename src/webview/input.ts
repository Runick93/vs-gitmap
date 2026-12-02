// Mouse and keyboard input of the map (FR-020 to FR-023): the wheel zooms around the cursor, the
// right button pans (and no context menu is ever shown), and Ctrl+0 (Cmd+0) resets the view.
import { wheelFactor, zoomAt, type Viewport } from './viewport';

export interface InputHost {
  getView(): Viewport;
  setView(view: Viewport): void;
  onReset(): void;
}

/** Starts listening on `target`; the returned function stops it. */
export function attachInput(target: HTMLElement, host: InputHost): () => void {
  let last: { x: number; y: number } | null = null;

  const onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const rect = target.getBoundingClientRect();
    const focus = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    host.setView(zoomAt(host.getView(), wheelFactor(event.deltaY, event.deltaMode), focus));
  };

  const onMouseDown = (event: MouseEvent): void => {
    target.focus({ preventScroll: true });
    if (event.button !== 2) return;
    event.preventDefault();
    last = { x: event.clientX, y: event.clientY };
  };

  const onMouseMove = (event: MouseEvent): void => {
    if (!last) return;
    const view = host.getView();
    host.setView({
      ...view,
      panX: view.panX + (event.clientX - last.x),
      panY: view.panY + (event.clientY - last.y),
    });
    last = { x: event.clientX, y: event.clientY };
  };

  const stopPanning = (): void => {
    last = null;
  };

  const onMouseUp = (event: MouseEvent): void => {
    if (event.button === 2) stopPanning();
  };

  const onContextMenu = (event: MouseEvent): void => event.preventDefault();

  const onKeyDown = (event: KeyboardEvent): void => {
    const reset =
      event.key === '0' && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey;
    if (!reset) return;
    event.preventDefault();
    host.onReset();
  };

  target.addEventListener('wheel', onWheel, { passive: false });
  target.addEventListener('mousedown', onMouseDown);
  target.addEventListener('contextmenu', onContextMenu);
  target.addEventListener('keydown', onKeyDown);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('blur', stopPanning);

  return () => {
    target.removeEventListener('wheel', onWheel);
    target.removeEventListener('mousedown', onMouseDown);
    target.removeEventListener('contextmenu', onContextMenu);
    target.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mouseup', onMouseUp);
    window.removeEventListener('blur', stopPanning);
  };
}

// Zoom and pan maths. A point of the world is drawn at `world * zoom + pan`.
import type { Bounds, Point, Size } from './geometry';

export interface Viewport {
  zoom: number;
  panX: number;
  panY: number;
}

/** Zoom limits (FR-021). */
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4;

/** Free space around the map when it is fitted to the area. */
const FIT_PADDING = 40;

export const clampZoom = (zoom: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

export function worldToScreen(view: Viewport, point: Point): Point {
  return { x: point.x * view.zoom + view.panX, y: point.y * view.zoom + view.panY };
}

export function screenToWorld(view: Viewport, point: Point): Point {
  return { x: (point.x - view.panX) / view.zoom, y: (point.y - view.panY) / view.zoom };
}

/** Zooms by `factor` keeping the world point under `focus` (screen coordinates) where it is. */
export function zoomAt(view: Viewport, factor: number, focus: Point): Viewport {
  const zoom = clampZoom(view.zoom * factor);
  const anchor = screenToWorld(view, focus);
  return { zoom, panX: focus.x - anchor.x * zoom, panY: focus.y - anchor.y * zoom };
}

export function centerOn(world: Point, area: Size, zoom: number): Viewport {
  return { zoom, panX: area.width / 2 - world.x * zoom, panY: area.height / 2 - world.y * zoom };
}

/**
 * Shows the whole map in the area between 10 % and 100 % (FR-032); when it does not fit even at
 * 10 %, 10 % centred on `focus` (HEAD or the most recent commit).
 */
export function fitView(content: Bounds, area: Size, focus: Point): Viewport {
  const width = Math.max(1, content.maxX - content.minX);
  const height = Math.max(1, content.maxY - content.minY);
  const fit = Math.min(
    (area.width - 2 * FIT_PADDING) / width,
    (area.height - 2 * FIT_PADDING) / height,
  );
  if (fit < MIN_ZOOM) return centerOn(focus, area, MIN_ZOOM);
  const center = { x: (content.minX + content.maxX) / 2, y: (content.minY + content.maxY) / 2 };
  return centerOn(center, area, Math.min(1, fit));
}

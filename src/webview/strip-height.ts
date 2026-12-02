// Height of the strip (FR-042): starts at 240, never below 210, never leaves the map with less
// than 200, and in a low editor it shrinks without changing the height the user chose.
import { MIN_MAP_HEIGHT, MIN_STRIP_HEIGHT } from '../shared/strip-limits';

export { DEFAULT_STRIP_HEIGHT, MIN_MAP_HEIGHT, MIN_STRIP_HEIGHT } from '../shared/strip-limits';

/**
 * The tallest strip allowed when `available` pixels are shared by the map and the strip: what
 * leaves the map 200 px. It is never below the minimum of the strip.
 */
export function maxStripHeight(available: number): number {
  return Math.max(MIN_STRIP_HEIGHT, available - MIN_MAP_HEIGHT);
}

export interface Drag {
  /** Height of the strip when the drag started. */
  startHeight: number;
  /** Vertical position of the pointer when the drag started. */
  startY: number;
  /** Vertical position of the pointer now. */
  y: number;
  /** Pixels shared by the map and the strip. */
  available: number;
}

/** The height after dragging the top edge: moving it up makes the strip taller. */
export function dragStripHeight(drag: Drag): number {
  const wanted = Math.round(drag.startHeight + (drag.startY - drag.y));
  return Math.min(maxStripHeight(drag.available), Math.max(MIN_STRIP_HEIGHT, wanted));
}

/** The height drawn for the chosen one: smaller if the editor is low, never below 210. */
export function shownStripHeight(chosen: number, available: number): number {
  return Math.max(MIN_STRIP_HEIGHT, Math.min(chosen, maxStripHeight(available)));
}

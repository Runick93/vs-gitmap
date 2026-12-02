// Limits of the height of the strip (FR-042). Shared by the extension, which saves the height,
// and the webview, which draws it. Must not import `vscode` or Node modules.

/** Height the strip starts at. */
export const DEFAULT_STRIP_HEIGHT = 240;
/** The strip never gets lower than this. */
export const MIN_STRIP_HEIGHT = 210;
/** The strip never leaves the map with less than this. */
export const MIN_MAP_HEIGHT = 200;
/** Upper bound of a saved value; the real maximum depends on the window. */
export const MAX_SAVED_STRIP_HEIGHT = 10_000;

/** The value to save for a height asked by the webview: a whole number in the allowed range. */
export function savedStripHeight(height: number): number {
  const whole = Math.round(height);
  return Math.min(MAX_SAVED_STRIP_HEIGHT, Math.max(MIN_STRIP_HEIGHT, whole));
}

// The bars over the commits with their date and time (RF-49). Pure: it decides what is drawn
// and how it is written; the renderer draws it.
import { X_STEP } from './geometry';

/** Width that the two texts of a bar need, with a little air, in pixels of the screen. */
export const BAR_SLOT_PX = 68;
/** Size of the texts of a bar at 100 % of zoom. */
export const BAR_FONT_PX = 10;

const pad = (value: number): string => String(value).padStart(2, '0');

/** The date as DD/MM/AAAA and the time as HH:MM, in the time zone of the computer (VS Code's). */
export function formatBar(seconds: number): { date: string; time: string } {
  const moment = new Date(seconds * 1000);
  return {
    date: `${pad(moment.getDate())}/${pad(moment.getMonth() + 1)}/${moment.getFullYear()}`,
    time: `${pad(moment.getHours())}:${pad(moment.getMinutes())}`,
  };
}

/** Every how many commits a bar is drawn, so that two texts never overlap at this zoom. */
export function barStride(zoom: number): number {
  return Math.max(1, Math.ceil(BAR_SLOT_PX / (X_STEP * zoom)));
}

/**
 * The commits in `range` (indexes, end excluded) that carry a bar: real commits whose rank is a
 * multiple of the stride, so that the bars stay where they are while the map is panned.
 */
export function barRanks(
  commits: ReadonlyArray<{ x: number; ghostOf: number }>,
  range: readonly [number, number],
  stride: number,
  isShown: (index: number) => boolean,
): number[] {
  const found: number[] = [];
  for (let i = range[0]; i < range[1]; i++) {
    const commit = commits[i];
    if (!commit || commit.ghostOf !== -1) continue;
    if (Math.round(commit.x) % stride !== 0) continue;
    if (isShown(i)) found.push(i);
  }
  return found;
}

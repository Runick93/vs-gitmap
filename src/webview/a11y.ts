// What the map tells assistive technology and how it respects reduced motion (FR-044, FR-017).
// Does not import `vscode`.
import { fillPlaceholders } from '../shared/nodata-text';

export interface Announced {
  short: string;
  title: string;
  /** The branch of the line of the commit, if it has one. */
  branch: string | null;
}

/** "Commit a1b2c3d: Fix typo, branch main", in the language of VS Code. */
export function selectionAnnouncement(info: Announced, t: (key: string) => string): string {
  return info.branch === null
    ? fillPlaceholders(t('Commit {0}: {1}'), [info.short, info.title])
    : fillPlaceholders(t('Commit {0}: {1}, branch {2}'), [info.short, info.title, info.branch]);
}

/** Writes the selection in the live region (as text, never as HTML); empty when nothing is selected. */
export function announceSelection(
  live: HTMLElement,
  info: Announced | null,
  t: (key: string) => string,
): void {
  live.textContent = info ? selectionAnnouncement(info, t) : '';
}

/** Reduced motion is on if `workbench.reduceMotion` says so or the system asks for it. */
export function shouldReduceMotion(workbenchSetting: boolean, systemPreference: boolean): boolean {
  return workbenchSetting || systemPreference;
}

/** The phase of the rotating selection ring: it stands still without a selection or with reduced motion. */
export function ringTime(now: number, reduceMotion: boolean, hasSelection: boolean): number {
  return reduceMotion || !hasSelection ? 0 : now;
}

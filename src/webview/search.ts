// Search of a commit by the beginning of its hash (FR-041). Pure; does not touch the DOM.
import { fillPlaceholders } from '../shared/nodata-text';
import type { MapData } from './state';
import type { Visibility } from './visibility';

/** The shortest text that is searched. */
export const MIN_QUERY_LENGTH = 4;

/**
 * The commits whose hash starts with `query` (from 4 characters, ignoring case), from the most
 * recent to the oldest. A node repeated on the lane of develop is the same commit: counted once.
 */
export function findMatches(data: MapData, query: string): number[] {
  const text = query.trim().toLowerCase();
  if (text.length < MIN_QUERY_LENGTH) return [];
  const found: number[] = [];
  data.commits.forEach((commit, index) => {
    if (commit.ghostOf === -1 && commit.hash.startsWith(text)) found.push(index);
  });
  return found.sort((a, b) => {
    const left = data.commits[a];
    const right = data.commits[b];
    if (!left || !right) return 0;
    return right.time - left.time || right.x - left.x;
  });
}

/** The match after `current`, starting again after the last one; -1 when there are none. */
export function nextMatch(current: number, count: number): number {
  return count === 0 ? -1 : (current + 1) % count;
}

/** "1 of N", or "No results". */
export function searchSummary(current: number, count: number, t: (key: string) => string): string {
  if (count === 0) return t('No results');
  return fillPlaceholders(t('{0} of {1}'), [String(current + 1), String(count)]);
}

export interface RevealTarget {
  /** The node to select and centre on. */
  node: number;
  /** The branch to show again so that the commit can be seen, if any (AC-60). */
  unhide: string | null;
}

/**
 * Where a found commit is seen: on its own node, on the repeated node of develop when only the
 * branch of the real one is hidden, or else after showing its branch again.
 */
export function revealTarget(data: MapData, visibility: Visibility, real: number): RevealTarget {
  if (visibility.commits[real]) return { node: real, unhide: null };
  const ghost = data.ghostByReal.get(real);
  if (ghost !== undefined && visibility.commits[ghost]) return { node: ghost, unhide: null };
  return { node: real, unhide: data.lineOfCommit[real]?.branch ?? null };
}

// The branches with their colours, for the "Branches" view, and the notes of the commits of the
// map (FR-034, FR-035, FR-017).
import { compareBranchNames } from '../graph/branch-kind';
import { fillPlaceholders } from '../shared/nodata-text';
import { LABEL_PAD_X } from './geometry';
import type { MapData } from './state';
import type { Palette } from './theme';

export interface LegendEntry {
  name: string;
  color: string;
}

/** Every local branch with the colour of its line, in order of priority. */
export function legendEntries(data: MapData, palette: Palette): LegendEntry[] {
  return data.refs
    .filter((ref) => ref.kind === 'branch')
    .sort((a, b) => compareBranchNames(a.name, b.name))
    .map((ref) => {
      const tip = data.indexByHash.get(ref.target);
      const line =
        data.lineByBranch.get(ref.name) ?? (tip === undefined ? undefined : data.lineOfCommit[tip]);
      return { name: ref.name, color: palette.lines[line?.colorKey ?? 'grey'] };
    });
}

/** "merge <branch>" for a merge, "revert" for a revert; null for any other commit. */
export function commitNote(
  data: MapData,
  index: number,
  t: (key: string) => string,
): string | null {
  const commit = data.commits[index];
  if (!commit || commit.ghostOf !== -1) return null;
  if (commit.kind === 'revert') return t('revert');
  if (commit.kind !== 'merge') return null;
  const merged = commit.parents[1];
  const line = merged === undefined || merged < 0 ? undefined : data.lineOfCommit[merged];
  const name = line?.branch ?? (line?.kind === 'develop' ? 'develop' : null);
  return name ? fillPlaceholders(t('merge {0}'), [name]) : t('merge');
}

/** Width of a label for `text`: the whole text plus its padding, with no limit. */
export function pillWidth(measure: (text: string) => number, text: string): number {
  return measure(text) + 2 * LABEL_PAD_X;
}

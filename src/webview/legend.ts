// The legend of the map and the notes of its commits (FR-034, FR-035, FR-017). Built with the
// DOM API only: a branch name is never interpreted as HTML, and it is never shortened.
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

/** What lets a branch of the legend be hidden and shown again with a click (FR-040). */
export interface LegendToggles {
  hidden: ReadonlySet<string>;
  onToggle(name: string): void;
}

export function renderLegend(
  root: HTMLElement,
  entries: readonly LegendEntry[],
  merge: { label: string; color: string },
  toggles?: LegendToggles,
): void {
  const list = document.createElement('ul');
  list.className = 'legend-list';
  for (const entry of entries) {
    const item = document.createElement('li');
    item.className = 'legend-item';
    const dot = document.createElement('span');
    dot.className = 'legend-dot';
    dot.style.backgroundColor = entry.color;
    const name = document.createElement('span');
    name.className = 'legend-name';
    name.textContent = entry.name;
    if (toggles) {
      // A button that is pressed while the branch is shown; "off" is a branch that is hidden.
      const shown = !toggles.hidden.has(entry.name);
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = shown ? 'legend-toggle' : 'legend-toggle legend-off';
      toggle.setAttribute('aria-pressed', String(shown));
      toggle.dataset.branch = entry.name;
      toggle.addEventListener('click', () => toggles.onToggle(entry.name));
      toggle.append(dot, name);
      item.append(toggle);
    } else {
      item.append(dot, name);
    }
    list.append(item);
  }
  const integration = document.createElement('li');
  integration.className = 'legend-item legend-merge';
  const dash = document.createElement('span');
  dash.className = 'legend-dash';
  dash.style.borderTopColor = merge.color;
  const label = document.createElement('span');
  label.className = 'legend-name';
  label.textContent = merge.label;
  integration.append(dash, label);
  list.append(integration);
  root.replaceChildren(list);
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

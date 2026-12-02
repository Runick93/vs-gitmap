// Which parts of the map are shown when branches are hidden from the legend (FR-040). Pure: the
// map itself never changes, only what is drawn and what can be selected. Must not touch the DOM.
import type { Edge } from '../shared/types';
import type { MapData } from './state';

export interface Visibility {
  /** Whether each node (by index) is shown. */
  commits: boolean[];
  /**
   * Repeated nodes of develop that stay while the real commit is hidden: they are drawn as an
   * ordinary filled node, with their hash.
   */
  promoted: Set<number>;
  /** Own lanes whose branch is hidden: their guide and name are faded. */
  hiddenLanes: Set<number>;
  /** Names of the hidden branches: their labels are not drawn. */
  hiddenRefs: ReadonlySet<string>;
}

/**
 * The commits of a hidden branch are not shown, and neither are the edges that reach them or leave
 * them. A branch without a line of its own only loses its label, and the lines merged without a
 * branch are always shown. The commit repeated on the lane of develop is shown unless both of its
 * places are hidden.
 */
export function computeVisibility(data: MapData, hiddenBranches: ReadonlySet<string>): Visibility {
  const hiddenLines = new Set<number>();
  const hiddenLanes = new Set<number>();
  for (const name of hiddenBranches) {
    const line = data.lineByBranch.get(name);
    if (!line) continue;
    hiddenLines.add(line.id);
    if (data.lanes[line.lane]?.own) hiddenLanes.add(line.lane);
  }

  const commits = data.commits.map((_, index) => {
    const line = data.lineOfCommit[index];
    return !(line && hiddenLines.has(line.id));
  });

  const promoted = new Set<number>();
  for (const [real, ghost] of data.ghostByReal) {
    if (!commits[real] && commits[ghost]) promoted.add(ghost);
  }
  return { commits, promoted, hiddenLanes, hiddenRefs: hiddenBranches };
}

export function isEdgeVisible(visibility: Visibility, edge: Edge): boolean {
  return visibility.commits[edge.from] === true && visibility.commits[edge.to] === true;
}

/** The selected node, or -1 if hiding a branch took it off the map (AC-55). */
export function keepSelection(visibility: Visibility, node: number): number {
  return node >= 0 && visibility.commits[node] === true ? node : -1;
}

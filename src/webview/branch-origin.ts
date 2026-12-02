// Where a branch was born (RF-50): the commit that a click on the branch goes to.
import type { MapData } from './state';

/**
 * The index of the first commit of the branch itself, the oldest one that is not a repeated node
 * of develop; the tip when the branch has no commits of its own; null when it is not on the map.
 */
export function originOf(data: MapData, name: string): number | null {
  const line = data.lineByBranch.get(name);
  if (line) {
    // Commits go from the oldest to the newest, so the first one found is the origin.
    for (let i = 0; i < data.commits.length; i++) {
      const commit = data.commits[i];
      if (commit && commit.ghostOf === -1 && data.lineOfCommit[i] === line) return i;
    }
  }
  const tip = data.refs.find((ref) => ref.kind === 'branch' && ref.name === name);
  const index = tip ? data.indexByHash.get(tip.target) : undefined;
  return index === undefined ? null : index;
}

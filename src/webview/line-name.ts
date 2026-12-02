// The name of a line of the map (RF-48). A line whose branch still exists has it; develop keeps
// its name on the segments that a merge reveals; a line whose branch was deleted takes the name
// that the merge that integrated it gives it, when the subject of the merge says one.
import type { Line } from '../shared/types';
import type { MapData } from './state';

const MERGE_SUBJECTS: RegExp[] = [
  // Merge branch 'x' [into y]
  /^Merge branch '([^']+)'/,
  // Merge remote-tracking branch 'origin/x' [into y]
  /^Merge remote-tracking branch '[^/']+\/([^']+)'/,
  // Merge pull request #N from owner/x
  /^Merge pull request #\d+ from [^/\s]+\/(\S+)/,
  // Merged in x (pull request #N)
  /^Merged in (\S+) \(pull request #\d+\)/,
];

/** The branch that the subject of a merge says was merged, or null. */
export function mergedBranchOf(subject: string): string | null {
  for (const pattern of MERGE_SUBJECTS) {
    const name = pattern.exec(subject)?.[1];
    if (name) return name;
  }
  return null;
}

const inferred = new WeakMap<MapData, Map<number, string | null>>();

/** What each line without a branch is called, read once from the merges of the map. */
function inferredNames(data: MapData): Map<number, string | null> {
  const cached = inferred.get(data);
  if (cached) return cached;
  const names = new Map<number, string | null>();
  for (let i = 0; i < data.commits.length; i++) {
    const commit = data.commits[i];
    if (!commit || commit.ghostOf !== -1) continue;
    for (const parent of commit.parents.slice(1)) {
      const line = parent < 0 ? undefined : data.lineOfCommit[parent];
      if (!line || line.branch !== null || names.get(line.id)) continue;
      const name = mergedBranchOf(commit.subject);
      if (name) names.set(line.id, name);
    }
  }
  inferred.set(data, names);
  return names;
}

/** The name to show for `line`, or null when nothing says what it was called. */
export function lineName(data: MapData, line: Line | undefined): string | null {
  if (!line) return null;
  if (line.branch !== null) return line.branch;
  if (line.kind === 'develop') return 'develop';
  return inferredNames(data).get(line.id) ?? null;
}

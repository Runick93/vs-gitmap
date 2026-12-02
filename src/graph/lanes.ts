// Own lanes and shared rows (FR-015, research R4). main, master, develop, the priority branch and
// a detached HEAD have a lane of their own; every other line goes to a row that is reused when
// the lines in it do not overlap. Pure; must not import `vscode`.
import type { Lane } from '../shared/types';
import type { AssignedLine } from './lines';

function ownGroup(line: AssignedLine): { key: string; rank: number } {
  switch (line.kind) {
    case 'main':
      return { key: `main:${line.branch}`, rank: line.branch === 'main' ? 0 : 1 };
    case 'develop':
      return { key: 'develop', rank: 2 };
    case 'head':
      return { key: 'head', rank: 4 };
    default:
      return { key: `branch:${line.branch}`, rank: 3 };
  }
}

export interface LaneAssignment {
  /** Lane of each line, indexed by the id of the line. */
  laneOfLine: number[];
  lanes: Lane[];
}

export function assignLanes(lines: readonly AssignedLine[]): LaneAssignment {
  const laneOfLine = new Array<number>(lines.length).fill(-1);
  const lanes: Lane[] = [];

  // Own lanes, in order: main, master, develop, priority branch, detached HEAD.
  const groups = new Map<string, { rank: number; members: AssignedLine[] }>();
  for (const line of lines) {
    if (!line.own) continue;
    const { key, rank } = ownGroup(line);
    const group = groups.get(key);
    if (group) group.members.push(line);
    else groups.set(key, { rank, members: [line] });
  }
  const ordered = [...groups.values()].sort(
    (a, b) =>
      a.rank - b.rank || (a.members[0] as AssignedLine).id - (b.members[0] as AssignedLine).id,
  );
  for (const group of ordered) {
    const index = lanes.length;
    lanes.push({
      index,
      own: true,
      label: group.members.find((line) => line.label !== null)?.label ?? null,
    });
    for (const line of group.members) laneOfLine[line.id] = index;
  }

  // Shared rows: the first row whose last line ended before this one starts.
  const firstShared = lanes.length;
  const rowEnds: number[] = [];
  const shared = lines
    .filter((line) => !line.own)
    .sort((a, b) => a.spanStart - b.spanStart || a.spanEnd - b.spanEnd || a.id - b.id);
  for (const line of shared) {
    let row = rowEnds.findIndex((end) => end < line.spanStart);
    if (row === -1) {
      row = rowEnds.length;
      rowEnds.push(line.spanEnd);
      lanes.push({ index: firstShared + row, own: false, label: null });
    } else {
      rowEnds[row] = line.spanEnd;
    }
    laneOfLine[line.id] = firstShared + row;
  }

  return { laneOfLine, lanes };
}

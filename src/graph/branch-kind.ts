// Kind and logical colour of a line by the name of its branch (FR-015, research R4). The real
// colour comes from the palette of the theme (webview/theme.ts). Must not import `vscode`.
import type { ColorKey, LineKind } from '../shared/types';

export function lineKindOf(name: string): LineKind {
  if (name === 'main' || name === 'master') return 'main';
  if (name === 'develop') return 'develop';
  if (/^feature\//i.test(name)) return 'feature';
  if (/^(?:hotfix|fix)\//i.test(name)) return 'fix';
  return 'other';
}

/**
 * Branches of the same kind share a colour; the other branches and a detached HEAD alternate
 * between violet and pink so that neighbours differ (`ordinal` counts the lines of those kinds in
 * order of priority). The lines without a branch, those of deleted branches, are grey (RF-52).
 */
export function colorFor(kind: LineKind, ordinal: number): ColorKey {
  switch (kind) {
    case 'main':
      return 'blue';
    case 'develop':
      return 'green';
    case 'feature':
      return 'yellow';
    case 'fix':
      return 'red';
    case 'unnamed':
      return 'grey';
    default:
      return ordinal % 2 === 0 ? 'violet' : 'pink';
  }
}

/** main, then master, then develop, then the rest. */
export function branchRank(name: string): number {
  return name === 'main' ? 0 : name === 'master' ? 1 : name === 'develop' ? 2 : 3;
}

/** The order of priority between branches: main, master, develop and then alphabetical. */
export function compareBranchNames(a: string, b: string): number {
  return branchRank(a) - branchRank(b) || (a < b ? -1 : a > b ? 1 : 0);
}

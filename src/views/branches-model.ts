// The rows of the "Branches" view (RF-34, RF-40) and their icons. No `vscode` import: it is
// plain data, so that the tests can check it without a VS Code.
import type { BranchItem } from '../shared/protocol';

export interface BranchesInput {
  items: readonly BranchItem[];
  hidden: readonly string[];
  /** Colour of the integration edges. */
  merge: string;
}

export type BranchRow =
  | { kind: 'branch'; name: string; color: string; hidden: boolean }
  | { kind: 'merge'; color: string };

/** One row per local branch, in the order of the map, and the reference "merge" last. */
export function branchRows(input: BranchesInput | null): BranchRow[] {
  if (!input) return [];
  const hidden = new Set(input.hidden);
  return [
    ...input.items.map((item): BranchRow => ({
      kind: 'branch',
      name: item.name,
      color: item.color,
      hidden: hidden.has(item.name),
    })),
    { kind: 'merge', color: input.merge },
  ];
}

/** The icon of a row as an SVG data URI: a dot of the colour of the branch, or the dashed stroke. */
export function branchIcon(color: string, hidden: boolean, shape: 'dot' | 'dash' = 'dot'): string {
  const opacity = hidden ? ' opacity="0.3"' : '';
  const body =
    shape === 'dash'
      ? `<line x1="1" y1="8" x2="15" y2="8" stroke="${color}" stroke-width="2" stroke-dasharray="3 2"${opacity}/>`
      : `<circle cx="8" cy="8" r="5" fill="${color}"${opacity}/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">${body}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

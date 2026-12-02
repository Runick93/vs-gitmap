// The legend and the notes of the map (FR-034, FR-035, FR-017, AC-49).
import { beforeEach, describe, expect, it } from 'vitest';
import { snapshotToMessages } from '../../../src/graph/blocks';
import { layout } from '../../../src/graph/layout';
import type { HeadInfo, RawCommit, Ref } from '../../../src/shared/types';
import { commitNote, legendEntries, pillWidth, renderLegend } from '../../../src/webview/legend';
import { SnapshotAssembler, type MapData } from '../../../src/webview/state';
import { paletteFor } from '../../../src/webview/theme';
import { branch, c, h, onBranch } from '../graph/helpers';

const SPANISH: Record<string, string> = {
  merge: 'merge',
  'merge {0}': 'merge {0}',
  revert: 'revert',
};
const t = (key: string): string => SPANISH[key] ?? key;
const palette = paletteFor('dark');

function mapOf(oldestFirst: RawCommit[], refs: Ref[], head: HeadInfo | null): MapData {
  const snapshot = layout({ commits: [...oldestFirst].reverse(), refs, head });
  const { blocks, end } = snapshotToMessages(snapshot);
  const assembler = new SnapshotAssembler();
  blocks.forEach((block) => assembler.apply(block));
  const data = assembler.finish(end);
  if (!data) throw new Error('the snapshot did not assemble');
  return data;
}

// AC-49: main merged into feature, and a revert on top.
// main: 1 <- 2; feature: 3 (over 1) <- 4 (merges main) <- 5 (revert).
const HISTORY = [
  c(1, []),
  c(2, [1]),
  c(3, [1]),
  c(4, [3, 2], "Merge branch 'main' into feature"),
  c(5, [4], 'Revert "add thing"'),
];
const REFS = [branch('main', 2), branch('feature/x', 5, true)];

describe('commitNote', () => {
  const data = mapOf(HISTORY, REFS, onBranch('feature/x', 5));
  const index = (n: number): number => data.indexByHash.get(h(n)) as number;

  it('names the branch a merge brings in: "merge main"', () => {
    expect(commitNote(data, index(4), t)).toBe('merge main');
  });

  it('marks a revert as "revert"', () => {
    expect(commitNote(data, index(5), t)).toBe('revert');
  });

  it('has no note for an ordinary commit', () => {
    expect(commitNote(data, index(3), t)).toBeNull();
    expect(commitNote(data, index(1), t)).toBeNull();
  });

  it('says just "merge" when the merged line has no branch name', () => {
    const history = [c(1, []), c(2, [1]), c(3, [1]), c(4, [2, 3], 'Merge something')];
    const unnamed = mapOf(history, [branch('main', 4, true)], onBranch('main', 4));
    expect(commitNote(unnamed, unnamed.indexByHash.get(h(4)) as number, t)).toBe('merge');
  });

  it('says "merge develop" for a segment of develop that no branch names', () => {
    const history = [c(1, []), c(2, [1]), c(3, [1]), c(4, [2, 3], "Merge branch 'develop'")];
    const map = mapOf(history, [branch('main', 4, true)], onBranch('main', 4));
    expect(commitNote(map, map.indexByHash.get(h(4)) as number, t)).toBe('merge develop');
  });

  it('says just "merge" when the second parent is not in the history', () => {
    const history = [c(2, [1]), c(3, [2, 99], 'Merge x')];
    const map = mapOf(history, [branch('main', 3, true)], onBranch('main', 3));
    expect(commitNote(map, map.indexByHash.get(h(3)) as number, t)).toBe('merge');
  });
});

describe('legendEntries', () => {
  const data = mapOf(HISTORY, REFS, onBranch('feature/x', 5));

  it('lists every local branch with the colour of its line, main first', () => {
    expect(legendEntries(data, palette)).toEqual([
      { name: 'main', color: palette.lines.blue },
      { name: 'feature/x', color: palette.lines.yellow },
    ]);
  });

  it('includes a branch that has no commits of its own, with the colour of the line that holds its tip', () => {
    const history = [c(1, []), c(2, [1])];
    const map = mapOf(history, [branch('main', 2, true), branch('alpha', 2)], onBranch('main', 2));
    expect(legendEntries(map, palette).map((e) => e.name)).toEqual(['main', 'alpha']);
    expect(legendEntries(map, palette)[1]?.color).toBe(palette.lines.blue);
  });

  it('does not list tags', () => {
    const tag: Ref = { name: 'v1', kind: 'tag', target: h(2), isHead: false };
    const map = mapOf(HISTORY, [...REFS, tag], onBranch('feature/x', 5));
    expect(legendEntries(map, palette).map((e) => e.name)).not.toContain('v1');
  });

  it('follows the priority: main, develop and then alphabetical', () => {
    const history = [c(1, []), c(2, [1]), c(3, [1]), c(4, [1]), c(5, [1])];
    const map = mapOf(
      history,
      [branch('zeta', 5), branch('alpha', 4), branch('develop', 3), branch('main', 2)],
      null,
    );
    expect(legendEntries(map, palette).map((e) => e.name)).toEqual([
      'main',
      'develop',
      'alpha',
      'zeta',
    ]);
  });
});

describe('renderLegend', () => {
  let root: HTMLElement;
  beforeEach(() => {
    document.body.innerHTML = '<div id="legend"></div>';
    root = document.getElementById('legend') as HTMLElement;
  });

  it('shows a coloured dot and the name of each branch, and the reference "merge"', () => {
    renderLegend(
      root,
      [
        { name: 'main', color: '#60a5fa' },
        { name: 'develop', color: '#7fb469' },
      ],
      { label: 'merge', color: '#24d2a0' },
    );
    const items = [...root.querySelectorAll('li')];
    expect(items.map((li) => li.textContent?.trim())).toEqual(['main', 'develop', 'merge']);
    expect((items[0]?.querySelector('.legend-dot') as HTMLElement).style.backgroundColor).not.toBe(
      '',
    );
    expect(items[2]?.classList.contains('legend-merge')).toBe(true);
  });

  it('never shortens a long name (FR-017)', () => {
    const long = 'feature/' + 'a-very-long-branch-name-'.repeat(12);
    renderLegend(root, [{ name: long, color: '#fff' }], { label: 'merge', color: '#0f0' });
    expect(root.querySelector('li')?.textContent?.trim()).toBe(long);
    expect(root.querySelector('li')?.textContent).not.toContain('…');
  });

  it('replaces the previous legend and never interprets a name as HTML', () => {
    renderLegend(root, [{ name: 'one', color: '#fff' }], { label: 'merge', color: '#0f0' });
    renderLegend(root, [{ name: '<img src=x onerror=1>', color: '#fff' }], {
      label: 'merge',
      color: '#0f0',
    });
    expect(root.querySelectorAll('ul')).toHaveLength(1);
    expect(root.querySelector('img')).toBeNull();
    expect(root.querySelector('li')?.textContent?.trim()).toBe('<img src=x onerror=1>');
  });
});

describe('renderLegend with toggles (FR-040)', () => {
  const entries = [
    { name: 'main', color: '#00f' },
    { name: 'feature/x', color: '#fa0' },
  ];
  const merge = { label: 'merge', color: '#888' };

  it('makes every branch a button that is pressed while the branch is shown', () => {
    const root = document.createElement('div');
    renderLegend(root, entries, merge, { hidden: new Set(['feature/x']), onToggle: () => {} });
    const buttons = [...root.querySelectorAll('button')];
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    expect(buttons[1]?.classList.contains('legend-off')).toBe(true);
    expect(buttons[1]?.textContent).toBe('feature/x');
  });

  it('reports the branch that was clicked, by its full name', () => {
    const root = document.createElement('div');
    const clicked: string[] = [];
    renderLegend(root, entries, merge, { hidden: new Set(), onToggle: (n) => clicked.push(n) });
    (root.querySelector('button[data-branch="feature/x"]') as HTMLButtonElement).click();
    expect(clicked).toEqual(['feature/x']);
  });

  it('leaves the reference of the merge edges as plain text', () => {
    const root = document.createElement('div');
    renderLegend(root, entries, merge, { hidden: new Set(), onToggle: () => {} });
    expect(root.querySelectorAll('button')).toHaveLength(2);
    expect(root.querySelector('.legend-merge')?.textContent).toBe('merge');
  });
});

describe('pillWidth (labels of the map)', () => {
  const measure = (text: string): number => text.length * 6.5;

  it('takes the full width of the name, with no limit', () => {
    const long = 'x'.repeat(400);
    expect(pillWidth(measure, long)).toBeGreaterThan(measure(long));
    expect(pillWidth(measure, long)).toBeGreaterThan(pillWidth(measure, 'short'));
  });

  it('grows with the text', () => {
    expect(pillWidth(measure, 'ab')).toBeLessThan(pillWidth(measure, 'abcd'));
  });
});

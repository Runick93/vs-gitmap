// The legend and the notes of the map (FR-034, FR-035, FR-017, AC-49).
import { describe, expect, it } from 'vitest';
import { snapshotToMessages } from '../../../src/graph/blocks';
import { layout } from '../../../src/graph/layout';
import type { HeadInfo, RawCommit, Ref } from '../../../src/shared/types';
import { commitNote, legendEntries, pillWidth } from '../../../src/webview/legend';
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

describe('the map has no legend (RF-34)', () => {
  it('draws no legend in the chrome of the map', async () => {
    const { buildChrome } = await import('../../../src/webview/chrome');
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.getElementById('app') as HTMLElement;
    const parts = buildChrome(root, {
      t: (key: string) => key,
      onRefresh: () => undefined,
      onFit: () => undefined,
    });
    expect(root.querySelector('.legend')).toBeNull();
    expect(parts).not.toHaveProperty('legend');
  });
});

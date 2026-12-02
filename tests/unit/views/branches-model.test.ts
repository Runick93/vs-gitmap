// The rows of the "Branches" view (RF-34, RF-40): one per local branch with its colour and an eye,
// open while the branch is shown and closed while it is hidden, and the "merge" reference.
import { describe, expect, it } from 'vitest';
import { branchIcon, branchRows } from '../../../src/views/branches-model';

const items = [
  { name: 'main', color: '#60a5fa' },
  { name: 'feat/x', color: '#f472b6' },
];

describe('branchRows', () => {
  it('lists the branches in the order they came, then "merge"', () => {
    const rows = branchRows({ items, hidden: [], merge: '#24d2a0' });
    expect(rows.map((row) => row.kind)).toEqual(['branch', 'branch', 'merge']);
    expect(rows[0]).toMatchObject({
      kind: 'branch',
      name: 'main',
      color: '#60a5fa',
      hidden: false,
    });
    expect(rows[2]).toMatchObject({ kind: 'merge', color: '#24d2a0' });
  });

  it('marks as hidden only the branches that are hidden', () => {
    const rows = branchRows({ items, hidden: ['feat/x'], merge: '#24d2a0' });
    expect(rows.map((row) => (row.kind === 'branch' ? row.hidden : null))).toEqual([
      false,
      true,
      null,
    ]);
  });

  it('ignores a hidden name that is no longer a branch', () => {
    const rows = branchRows({ items, hidden: ['gone'], merge: '#24d2a0' });
    expect(rows).toHaveLength(3);
  });

  it('is empty when there is no map', () => {
    expect(branchRows(null)).toEqual([]);
  });
});

describe('branchIcon', () => {
  it('draws a dot of the colour of the branch', () => {
    const svg = decodeURIComponent(
      branchIcon('#60a5fa', false).replace(/^data:image\/svg\+xml,/, ''),
    );
    expect(svg).toContain('#60a5fa');
    expect(svg).toContain('<circle');
  });

  it('fades the dot of a hidden branch', () => {
    const shown = decodeURIComponent(branchIcon('#60a5fa', false));
    const hidden = decodeURIComponent(branchIcon('#60a5fa', true));
    expect(hidden).not.toBe(shown);
    expect(hidden).toContain('opacity');
  });

  it('draws the dashed stroke of "merge"', () => {
    expect(decodeURIComponent(branchIcon('#24d2a0', false, 'dash'))).toContain('stroke-dasharray');
  });
});

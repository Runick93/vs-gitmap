// The bars with the date and the time over each commit (RF-49, AC-75).
import { describe, expect, it } from 'vitest';
import { X_STEP } from '../../../src/webview/geometry';
import { barRanks, barStride, formatBar } from '../../../src/webview/time-bars';

describe('formatBar', () => {
  it('writes the date as DD/MM/AAAA and the time as HH:MM, padded', () => {
    const seconds = new Date(2026, 2, 5, 14, 7).getTime() / 1000;
    expect(formatBar(seconds)).toEqual({ date: '05/03/2026', time: '14:07' });
  });

  it('writes midnight as 00:00 and the last day of the year', () => {
    const seconds = new Date(2025, 11, 31, 0, 0).getTime() / 1000;
    expect(formatBar(seconds)).toEqual({ date: '31/12/2025', time: '00:00' });
  });
});

describe('barStride', () => {
  it('draws a bar over every commit when they are far enough apart', () => {
    expect(barStride(1)).toBe(1);
    expect(barStride(2)).toBe(1);
  });

  it('skips commits so that two texts never overlap when zoomed out', () => {
    for (const zoom of [0.9, 0.7, 0.5, 0.3, 0.15]) {
      expect(barStride(zoom) * X_STEP * zoom).toBeGreaterThanOrEqual(68);
    }
    expect(barStride(0.5)).toBeGreaterThan(barStride(0.9));
  });
});

describe('barRanks', () => {
  const commits = [
    { x: 0, ghostOf: -1 },
    { x: 1, ghostOf: -1 },
    { x: 2, ghostOf: -1 },
    { x: 2, ghostOf: 2 },
    { x: 3, ghostOf: -1 },
    { x: 4, ghostOf: -1 },
  ];

  it('lists the commits that carry a bar, never a repeated node of develop', () => {
    expect(barRanks(commits, [0, 6], 1, () => true)).toEqual([0, 1, 2, 4, 5]);
  });

  it('keeps the commits whose rank is a multiple of the stride, so the bars stay put while panning', () => {
    expect(barRanks(commits, [0, 6], 2, () => true)).toEqual([0, 2, 5]);
  });

  it('leaves out the commits that are hidden', () => {
    expect(barRanks(commits, [0, 6], 1, (index) => index !== 1)).toEqual([0, 2, 4, 5]);
  });

  it('only looks at the range it is given', () => {
    expect(barRanks(commits, [4, 6], 1, () => true)).toEqual([4, 5]);
  });
});

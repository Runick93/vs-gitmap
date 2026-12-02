// Where a branch was born: the commit that a click on the branch in the "Branches" view goes to
// (RF-50, AC-76).
import { describe, expect, it } from 'vitest';
import type { Line, Ref } from '../../../src/shared/types';
import { originOf } from '../../../src/webview/branch-origin';
import { fullHash, mapOf } from './map-fixture';

const MAIN: Line = { id: 0, branch: 'main', kind: 'main', colorKey: 'blue', lane: 0 };
const FEATURE: Line = { id: 1, branch: 'feature/x', kind: 'feature', colorKey: 'yellow', lane: 1 };
const branch = (name: string, target: string): Ref => ({
  name,
  kind: 'branch',
  target,
  isHead: false,
});
// 0 m1 and 1 m2 (main); 2 f1 and 3 f2 (feature/x, forked from m1); 4 m3 (main); 5 m3 repeated.
const COMMITS = [
  { hash: fullHash(1), x: 0, lane: 0, lineId: 0 },
  { hash: fullHash(2), x: 1, lane: 0, lineId: 0 },
  { hash: fullHash(3), x: 2, lane: 1, lineId: 1 },
  { hash: fullHash(4), x: 3, lane: 1, lineId: 1 },
  { hash: fullHash(5), x: 4, lane: 0, lineId: 0 },
  { hash: fullHash(5), x: 4, lane: 1, lineId: 1, ghostOf: fullHash(5) },
];
const REFS = [
  branch('main', fullHash(5)),
  branch('feature/x', fullHash(4)),
  branch('same-tip', fullHash(2)),
];
const data = mapOf(COMMITS, [MAIN, FEATURE], { refs: REFS });

describe('originOf', () => {
  it('is the first commit of the branch itself, the oldest one', () => {
    expect(originOf(data, 'feature/x')).toBe(2);
    expect(originOf(data, 'main')).toBe(0);
  });

  it('never picks the repeated node of develop', () => {
    expect(data.commits[originOf(data, 'main') ?? -1]?.ghostOf).toBe(-1);
  });

  it('goes to the tip of a branch that has no commits of its own', () => {
    expect(originOf(data, 'same-tip')).toBe(1);
  });

  it('is null for a branch that is not on the map', () => {
    expect(originOf(data, 'nope')).toBeNull();
  });
});

// Search of a commit by the beginning of its hash (FR-041, AC-58 to AC-60).
import { describe, expect, it } from 'vitest';
import type { Edge, Line } from '../../../src/shared/types';
import { findMatches, nextMatch, revealTarget, searchSummary } from '../../../src/webview/search';
import { computeVisibility } from '../../../src/webview/visibility';
import { mapOf } from './map-fixture';

const hash = (prefix: string): string => prefix.padEnd(40, '0');

const MAIN: Line = { id: 0, branch: 'main', kind: 'main', colorKey: 'blue', lane: 0 };
const DEVELOP: Line = { id: 1, branch: 'develop', kind: 'develop', colorKey: 'green', lane: 1 };
const FEATURE: Line = { id: 2, branch: 'feature/x', kind: 'feature', colorKey: 'yellow', lane: 2 };

// Oldest to newest by `time`: a1b2c3d, a1b2c9e (same start up to 5 characters), ffee001.
const FIRST = hash('a1b2c3d');
const SECOND = hash('a1b2c9e');
const THIRD = hash('ffee001');
const SHARED = hash('0badf00');
const ONLY_FEATURE = hash('feed123');
const EDGES: Edge[] = [];

const data = mapOf(
  [
    { hash: FIRST, x: 0, lane: 0, lineId: 0, time: 100 },
    { hash: SECOND, x: 1, lane: 0, lineId: 0, time: 200 },
    { hash: THIRD, x: 2, lane: 0, lineId: 0, time: 300 },
    { hash: SHARED, x: 3, lane: 0, lineId: 0, time: 400 },
    { hash: SHARED, x: 3, lane: 1, lineId: 1, time: 400, ghostOf: SHARED },
    { hash: ONLY_FEATURE, x: 4, lane: 2, lineId: 2, time: 350 },
  ],
  [MAIN, DEVELOP, FEATURE],
  {
    lanes: [
      { index: 0, own: true, label: 'main' },
      { index: 1, own: true, label: 'develop' },
      { index: 2, own: false, label: null },
    ],
    edges: EDGES,
  },
);
const at = (hashValue: string): number => data.indexByHash.get(hashValue) as number;

describe('findMatches', () => {
  it('finds a commit by the first characters of its hash (AC-58)', () => {
    expect(findMatches(data, 'ffee001')).toEqual([at(THIRD)]);
  });

  it('needs at least 4 characters', () => {
    expect(findMatches(data, 'a1b')).toEqual([]);
    expect(findMatches(data, '')).toEqual([]);
    expect(findMatches(data, '   ')).toEqual([]);
    expect(findMatches(data, 'a1b2')).toHaveLength(2);
  });

  it('ignores the case and the spaces around the text', () => {
    expect(findMatches(data, ' FFEE001 ')).toEqual([at(THIRD)]);
  });

  it('only matches the beginning of the hash, not the middle', () => {
    expect(findMatches(data, 'ee001')).toEqual([]);
  });

  it('orders the matches from the most recent to the oldest', () => {
    expect(findMatches(data, 'a1b2')).toEqual([at(SECOND), at(FIRST)]);
  });

  it('finds nothing for a text that starts no hash (AC-59)', () => {
    expect(findMatches(data, '1234567')).toEqual([]);
  });

  it('counts the commit repeated on the lane of develop once', () => {
    expect(findMatches(data, '0badf00')).toEqual([at(SHARED)]);
  });
});

describe('nextMatch', () => {
  it('goes to the next one and starts again after the last one', () => {
    expect(nextMatch(0, 3)).toBe(1);
    expect(nextMatch(2, 3)).toBe(0);
  });

  it('stays on the only match', () => {
    expect(nextMatch(0, 1)).toBe(0);
  });

  it('has nowhere to go without matches', () => {
    expect(nextMatch(0, 0)).toBe(-1);
  });
});

describe('searchSummary', () => {
  it('says "1 of N" with the translated texts', () => {
    const t = (key: string): string => ({ '{0} of {1}': '{0} de {1}' })[key] ?? key;
    expect(searchSummary(0, 3, t)).toBe('1 de 3');
    expect(searchSummary(2, 3, t)).toBe('3 de 3');
  });

  it('says "No results" when nothing matches (AC-59)', () => {
    const t = (key: string): string => ({ 'No results': 'Sin resultados' })[key] ?? key;
    expect(searchSummary(-1, 0, t)).toBe('Sin resultados');
  });
});

describe('revealTarget', () => {
  it('goes to the commit when it is visible', () => {
    const vis = computeVisibility(data, new Set());
    expect(revealTarget(data, vis, at(THIRD))).toEqual({ node: at(THIRD), unhide: null });
  });

  it('shows again the branch of a hidden commit that is seen nowhere else (AC-60)', () => {
    const vis = computeVisibility(data, new Set(['feature/x']));
    expect(revealTarget(data, vis, at(ONLY_FEATURE))).toEqual({
      node: at(ONLY_FEATURE),
      unhide: 'feature/x',
    });
  });

  it('goes to the repeated node when only the branch of the real commit is hidden', () => {
    const vis = computeVisibility(data, new Set(['main']));
    const ghost = data.ghostByReal.get(at(SHARED)) as number;
    expect(revealTarget(data, vis, at(SHARED))).toEqual({ node: ghost, unhide: null });
  });

  it('shows the branch again when the commit is hidden in both of its places', () => {
    const vis = computeVisibility(data, new Set(['main', 'develop']));
    expect(revealTarget(data, vis, at(SHARED))).toEqual({ node: at(SHARED), unhide: 'main' });
  });
});

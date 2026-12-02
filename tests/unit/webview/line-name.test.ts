// The name of a line, also when its branch is gone: it is read from the merge that integrated it
// (RF-48).
import { describe, expect, it } from 'vitest';
import type { Line } from '../../../src/shared/types';
import { lineName } from '../../../src/webview/line-name';
import { fullHash, mapOf } from './map-fixture';

const MAIN: Line = { id: 0, branch: 'main', kind: 'main', colorKey: 'blue', lane: 0 };
const GONE: Line = { id: 1, branch: null, kind: 'unnamed', colorKey: 'pink', lane: 1 };
const DEVELOP: Line = { id: 2, branch: null, kind: 'develop', colorKey: 'green', lane: 2 };

/** main: 0 - 2 (a merge of 1, which is on `GONE`), with the subject of the merge to choose. */
const mapWith = (subject: string) =>
  mapOf(
    [
      { hash: fullHash(1), x: 0, lane: 0, lineId: 0 },
      { hash: fullHash(2), x: 1, lane: 1, lineId: 1, parents: [fullHash(1)] },
      {
        hash: fullHash(3),
        x: 2,
        lane: 0,
        lineId: 0,
        kind: 'merge',
        subject,
        parents: [fullHash(1), fullHash(2)],
      },
    ],
    [MAIN, GONE, DEVELOP],
  );

describe('lineName', () => {
  it('uses the branch of the line when it has one', () => {
    const data = mapWith('whatever');
    expect(lineName(data, MAIN)).toBe('main');
  });

  it('calls develop the segments of develop that have no branch', () => {
    expect(lineName(mapWith('whatever'), DEVELOP)).toBe('develop');
  });

  it.each([
    ["Merge branch 'feature/x' into main", 'feature/x'],
    ["Merge branch 'feature/x'", 'feature/x'],
    ["Merge remote-tracking branch 'origin/feature/x' into main", 'feature/x'],
    ['Merge pull request #12 from acme/feature/x', 'feature/x'],
    ['Merged in feature/x (pull request #4)', 'feature/x'],
  ])('reads the name of a deleted branch from the merge: %s', (subject, expected) => {
    expect(lineName(mapWith(subject), GONE)).toBe(expected);
  });

  it('says nothing when the merge does not name the branch', () => {
    expect(lineName(mapWith('merge'), GONE)).toBeNull();
  });
});

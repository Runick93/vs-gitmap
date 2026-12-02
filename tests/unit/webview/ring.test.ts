// The ring of the selected commit takes the colour of its branch (AC-65).
import { describe, expect, it } from 'vitest';
import type { Line } from '../../../src/shared/types';
import { ringColor } from '../../../src/webview/canvas-renderer';
import { paletteFor } from '../../../src/webview/theme';
import { fullHash, mapOf } from './map-fixture';

const MAIN: Line = { id: 0, branch: 'main', kind: 'main', colorKey: 'blue', lane: 0 };
const FEATURE: Line = { id: 1, branch: 'feature/x', kind: 'feature', colorKey: 'yellow', lane: 1 };
const data = mapOf(
  [
    { hash: fullHash(1), x: 0, lane: 0, lineId: 0 },
    { hash: fullHash(2), x: 1, lane: 1, lineId: 1 },
  ],
  [MAIN, FEATURE],
);
const palette = paletteFor('dark');

describe('ringColor', () => {
  it('is the colour of the line of the selected commit', () => {
    expect(ringColor(data, 0, palette)).toBe(palette.lines.blue);
    expect(ringColor(data, 1, palette)).toBe(palette.lines.yellow);
  });

  it('is grey when the commit is not on the map', () => {
    expect(ringColor(data, 99, palette)).toBe(palette.lines.grey);
  });
});

// Palettes of the branches in the light, dark and high-contrast themes (FR-015, FR-038, AC-24):
// every colour reads on the background of its theme (3:1 for marks, 4.5:1 for the text drawn
// with it), no two kinds of branch share a value, and the colour of the integrations is not
// used by any branch.
import { describe, expect, it } from 'vitest';
import type { ThemeKind } from '../../../src/shared/protocol';
import { colorFor } from '../../../src/graph/branch-kind';
import { contrastRatio, paletteFor } from '../../../src/webview/theme';

const BACKGROUNDS: Record<ThemeKind, string[]> = {
  dark: ['#000000', '#080809', '#1e1e1e'],
  light: ['#ffffff', '#f3f3f3'],
  hc: ['#000000'],
  'hc-light': ['#ffffff'],
};
const KINDS = Object.keys(BACKGROUNDS) as ThemeKind[];

describe.each(KINDS)('the %s palette', (kind) => {
  const palette = paletteFor(kind);
  const named = {
    ...palette.lines,
    merge: palette.merge,
  };

  it('has 3:1 of contrast for every mark against the background', () => {
    for (const [name, colour] of Object.entries(named)) {
      for (const background of BACKGROUNDS[kind]) {
        expect(
          contrastRatio(colour, background),
          `${name} on ${background}`,
        ).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('has 4.5:1 of contrast for the text drawn in its colours (lane names, notes)', () => {
    for (const [name, colour] of Object.entries(named)) {
      for (const background of BACKGROUNDS[kind]) {
        expect(
          contrastRatio(colour, background),
          `${name} on ${background}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('has no repeated value between kinds of branch', () => {
    const values = Object.values(named).map((value) => value.toLowerCase());
    expect(new Set(values).size).toBe(values.length);
  });

  it('keeps the colour of the integrations away from every kind of branch', () => {
    const kinds = ['main', 'develop', 'feature', 'fix', 'other', 'head', 'unnamed'] as const;
    for (const lineKind of kinds) {
      for (const ordinal of [0, 1, 2, 3]) {
        const colour = palette.lines[colorFor(lineKind, ordinal)];
        expect(colour.toLowerCase()).not.toBe(palette.merge.toLowerCase());
      }
    }
  });

  it('keeps the colours of the branches apart from each other', () => {
    // Violet and pink are the two the kinds without a fixed colour alternate between.
    expect(palette.lines.violet.toLowerCase()).not.toBe(palette.lines.pink.toLowerCase());
    expect(palette.lines.blue.toLowerCase()).not.toBe(palette.lines.green.toLowerCase());
  });
});

describe('the themes differ from each other', () => {
  it('uses different values for the same colour in light and in dark', () => {
    for (const key of Object.keys(paletteFor('dark').lines) as Array<
      keyof ReturnType<typeof paletteFor>['lines']
    >) {
      expect(paletteFor('light').lines[key]).not.toBe(paletteFor('dark').lines[key]);
    }
  });
});

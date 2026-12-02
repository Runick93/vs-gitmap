// Palettes by theme kind (FR-038, R5): every branch colour has at least 3:1 against the
// background, and no colour value is repeated inside a palette.
import { describe, expect, it } from 'vitest';
import type { ThemeKind } from '../../../src/shared/protocol';
import { contrastRatio, paletteFor, themeFromClasses } from '../../../src/webview/theme';

const BACKGROUNDS: Record<ThemeKind, string[]> = {
  dark: ['#000000', '#080809', '#1e1e1e'],
  light: ['#ffffff', '#f3f3f3'],
  hc: ['#000000'],
  'hc-light': ['#ffffff'],
};

describe('contrastRatio', () => {
  it('is 21 between black and white and 1 for equal colours', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#336699', '#336699')).toBeCloseTo(1, 9);
  });
});

describe.each(Object.keys(BACKGROUNDS) as ThemeKind[])('palette of the %s theme', (kind) => {
  const palette = paletteFor(kind);
  const colours = { ...palette.lines, merge: palette.merge, tag: palette.tag };

  it('has 3:1 of contrast against the backgrounds of its theme', () => {
    for (const [name, colour] of Object.entries(colours)) {
      for (const background of BACKGROUNDS[kind]) {
        expect(
          contrastRatio(colour, background),
          `${name} on ${background}`,
        ).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('has no repeated colour values', () => {
    const values = Object.values(palette.lines).concat(palette.merge);
    expect(new Set(values.map((v) => v.toLowerCase())).size).toBe(values.length);
  });

  it('has a colour for every colour key', () => {
    expect(Object.keys(palette.lines).sort()).toEqual([
      'blue',
      'green',
      'grey',
      'pink',
      'red',
      'violet',
      'yellow',
    ]);
  });
});

describe('palette of the dark theme (reference mock-up, R18)', () => {
  it('uses the colours of the mock-up', () => {
    const palette = paletteFor('dark');
    expect(palette.lines.blue).toBe('#60a5fa');
    expect(palette.lines.green).toBe('#7fb469');
    expect(palette.lines.yellow).toBe('#ffc21c');
    expect(palette.merge).toBe('#24d2a0');
    expect(palette.lines.grey).toBe('#929299');
  });
});

describe('themeFromClasses', () => {
  it.each([
    [['vscode-light'], 'light'],
    [['vscode-dark'], 'dark'],
    [['vscode-high-contrast'], 'hc'],
    [['vscode-high-contrast', 'vscode-high-contrast-dark'], 'hc'],
    [['vscode-high-contrast-light'], 'hc-light'],
    [['vscode-high-contrast', 'vscode-high-contrast-light'], 'hc-light'],
  ] as Array<[string[], ThemeKind]>)('%j -> %s', (classes, expected) => {
    expect(themeFromClasses(classes)).toBe(expected);
  });

  it('falls back to dark', () => {
    expect(themeFromClasses([])).toBe('dark');
    expect(themeFromClasses(['something'])).toBe('dark');
  });
});

// Palettes of the branches by kind of theme and reading of the colours of VS Code (FR-038).
// Every colour has at least 3:1 of contrast against the background of its theme and no value
// is repeated inside a palette (checked by tests/unit/webview/theme.test.ts).
import type { ThemeKind } from '../shared/protocol';
import type { ColorKey } from '../shared/types';

export interface Palette {
  lines: Record<ColorKey, string>;
  /** Integration edges and the "merge" note. */
  merge: string;
  /** Tags and annotations. */
  tag: string;
}

function palette(lines: Record<ColorKey, string>, merge: string): Palette {
  return { lines, merge, tag: lines.grey };
}

const PALETTES: Record<ThemeKind, Palette> = {
  // The dark one is the reference mock-up (research R18).
  dark: palette(
    {
      blue: '#60a5fa',
      green: '#7fb469',
      yellow: '#ffc21c',
      red: '#f87171',
      violet: '#a78bfa',
      pink: '#f472b6',
      grey: '#929299',
    },
    '#24d2a0',
  ),
  light: palette(
    {
      blue: '#1d63c9',
      green: '#3a7a2a',
      yellow: '#9a6700',
      red: '#c62828',
      violet: '#6d44c9',
      pink: '#c2185b',
      grey: '#6b6b73',
    },
    '#0b7a5c',
  ),
  hc: palette(
    {
      blue: '#6cb6ff',
      green: '#8ddb6b',
      yellow: '#ffd33d',
      red: '#ff7b72',
      violet: '#c4a7ff',
      pink: '#ff8ccf',
      grey: '#bdbdbd',
    },
    '#3ce6b6',
  ),
  'hc-light': palette(
    {
      blue: '#0b3d91',
      green: '#1e5c0e',
      yellow: '#6e4a00',
      red: '#8f1111',
      violet: '#4b2a9f',
      pink: '#8f1250',
      grey: '#4a4a4a',
    },
    '#00573f',
  ),
};

export const paletteFor = (kind: ThemeKind): Palette => PALETTES[kind];

/** The kind of theme from the classes VS Code puts on `body`. */
export function themeFromClasses(classes: Iterable<string>): ThemeKind {
  const set = new Set(classes);
  if (set.has('vscode-high-contrast-light')) return 'hc-light';
  if (set.has('vscode-high-contrast')) return 'hc';
  if (set.has('vscode-light')) return 'light';
  return 'dark';
}

function luminance(hex: string): number {
  const value = parseInt(hex.slice(1), 16);
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => {
    const unit = channel / 255;
    return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
  });
  const [red, green, blue] = channels as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** WCAG contrast ratio between two `#rrggbb` colours. */
export function contrastRatio(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

/** Colours and fonts of the interface, resolved from the CSS variables of VS Code. */
export interface UiColors {
  background: string;
  foreground: string;
  muted: string;
  guide: string;
  focus: string;
  monoFont: string;
}

export function readUiColors(style: CSSStyleDeclaration): UiColors {
  const read = (name: string, fallback: string): string =>
    style.getPropertyValue(name).trim() || fallback;
  const foreground = read('--vscode-editor-foreground', '#cccccc');
  return {
    background: read('--vscode-editor-background', '#1e1e1e'),
    foreground,
    muted: read('--vscode-descriptionForeground', foreground),
    guide: read(
      '--vscode-editorIndentGuide-background1',
      read('--vscode-editorWidget-border', '#444444'),
    ),
    focus: read('--vscode-focusBorder', '#007fd4'),
    monoFont: read('--vscode-editor-font-family', 'monospace'),
  };
}

// Kind and logical colour of a line by the name of its branch (FR-015, research R4).
import { describe, expect, it } from 'vitest';
import { colorFor, lineKindOf } from '../../../src/graph/branch-kind';

describe('lineKindOf', () => {
  it.each([
    ['main', 'main'],
    ['master', 'main'],
    ['develop', 'develop'],
    ['feature/login', 'feature'],
    ['feature/login/v2', 'feature'],
    ['Feature/Login', 'feature'],
    ['hotfix/1.2.3', 'fix'],
    ['fix/typo', 'fix'],
    ['Hotfix/x', 'fix'],
  ] as const)('%s is %s', (name, kind) => {
    expect(lineKindOf(name)).toBe(kind);
  });

  it.each([
    'claude/x',
    'feature',
    'fix',
    'fixture/x',
    'bugfix/x',
    'release/1.0',
    'develop/x',
    'developer',
    'origin/main',
    'mainline',
    'user/feature/x',
    '',
  ])('%j is another kind', (name) => {
    expect(lineKindOf(name)).toBe('other');
  });
});

describe('colorFor', () => {
  it('uses the colour of the kind for main, develop, feature and fix', () => {
    expect(colorFor('main', 0)).toBe('blue');
    expect(colorFor('develop', 0)).toBe('green');
    expect(colorFor('feature', 0)).toBe('yellow');
    expect(colorFor('fix', 0)).toBe('red');
  });

  it('does not depend on the ordinal for those kinds (the same kind shares its colour)', () => {
    for (const ordinal of [0, 1, 2, 7]) {
      expect(colorFor('feature', ordinal)).toBe('yellow');
      expect(colorFor('main', ordinal)).toBe('blue');
    }
  });

  it.each(['other', 'head'] as const)(
    'alternates violet and pink for %s, so neighbours differ',
    (kind) => {
      expect(colorFor(kind, 0)).toBe('violet');
      expect(colorFor(kind, 1)).toBe('pink');
      expect(colorFor(kind, 2)).toBe('violet');
      expect(colorFor(kind, 3)).toBe('pink');
    },
  );

  it('draws the lines of dead branches (no branch) in grey (RF-52)', () => {
    for (let ordinal = 0; ordinal < 4; ordinal++) expect(colorFor('unnamed', ordinal)).toBe('grey');
  });

  it('uses grey for no live branch', () => {
    for (const kind of ['main', 'develop', 'feature', 'fix', 'other', 'head'] as const) {
      for (let ordinal = 0; ordinal < 4; ordinal++)
        expect(colorFor(kind, ordinal)).not.toBe('grey');
    }
  });
});

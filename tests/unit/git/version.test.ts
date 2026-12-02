// FR-006 / research R2: minimum git 2.30, reftable from 2.45.
import { describe, expect, it } from 'vitest';
import {
  MIN_GIT_VERSION,
  REFTABLE_MIN_VERSION,
  checkGitVersion,
  compareVersions,
  formatVersion,
  parseGitVersion,
  supportsReftable,
} from '../../../src/git/version';

describe('parseGitVersion', () => {
  it.each([
    ['git version 2.46.1.windows.1', { major: 2, minor: 46, patch: 1 }],
    ['git version 2.39.3 (Apple Git-146)\n', { major: 2, minor: 39, patch: 3 }],
    ['git version 2.30.0', { major: 2, minor: 30, patch: 0 }],
    ['git version 2.45', { major: 2, minor: 45, patch: 0 }],
    ['git version 2.45.0-rc1', { major: 2, minor: 45, patch: 0 }],
    ['git version 2.43.0.rc2.1.gabcdef', { major: 2, minor: 43, patch: 0 }],
    ['git version 10.1.2', { major: 10, minor: 1, patch: 2 }],
  ])('parses %j', (output, expected) => {
    expect(parseGitVersion(output)).toEqual(expected);
  });

  it.each(['', 'not git', 'git version', 'git version x.y.z', 'version 2', '2', 'git version 2.'])(
    'returns null for %j',
    (output) => {
      expect(parseGitVersion(output)).toBeNull();
    },
  );
});

describe('compareVersions', () => {
  it('orders by major, minor and patch', () => {
    expect(compareVersions({ major: 2, minor: 29, patch: 9 }, MIN_GIT_VERSION)).toBeLessThan(0);
    expect(compareVersions({ major: 2, minor: 30, patch: 0 }, MIN_GIT_VERSION)).toBe(0);
    expect(compareVersions({ major: 2, minor: 30, patch: 1 }, MIN_GIT_VERSION)).toBeGreaterThan(0);
    expect(compareVersions({ major: 3, minor: 0, patch: 0 }, MIN_GIT_VERSION)).toBeGreaterThan(0);
    expect(compareVersions({ major: 1, minor: 99, patch: 99 }, MIN_GIT_VERSION)).toBeLessThan(0);
  });
});

describe('checkGitVersion (minimum 2.30)', () => {
  it('accepts 2.30.0 and later', () => {
    expect(checkGitVersion({ major: 2, minor: 30, patch: 0 })).toEqual({ ok: true });
    expect(checkGitVersion({ major: 2, minor: 46, patch: 1 })).toEqual({ ok: true });
    expect(checkGitVersion({ major: 3, minor: 0, patch: 0 })).toEqual({ ok: true });
  });

  it('rejects older versions reporting required and installed versions', () => {
    expect(checkGitVersion({ major: 2, minor: 29, patch: 3 })).toEqual({
      ok: false,
      reason: 'gitTooOld',
      required: '2.30',
      installed: '2.29.3',
    });
    expect(checkGitVersion({ major: 1, minor: 8, patch: 0 })).toMatchObject({
      ok: false,
      installed: '1.8.0',
    });
  });

  it('exposes the thresholds', () => {
    expect(MIN_GIT_VERSION).toEqual({ major: 2, minor: 30, patch: 0 });
    expect(REFTABLE_MIN_VERSION).toEqual({ major: 2, minor: 45, patch: 0 });
  });
});

describe('supportsReftable (2.45)', () => {
  it('is false before 2.45 and true from 2.45', () => {
    expect(supportsReftable({ major: 2, minor: 44, patch: 9 })).toBe(false);
    expect(supportsReftable({ major: 2, minor: 45, patch: 0 })).toBe(true);
    expect(supportsReftable({ major: 2, minor: 46, patch: 1 })).toBe(true);
    expect(supportsReftable({ major: 3, minor: 0, patch: 0 })).toBe(true);
  });
});

describe('formatVersion', () => {
  it('prints major.minor.patch', () => {
    expect(formatVersion({ major: 2, minor: 30, patch: 0 })).toBe('2.30.0');
  });
});

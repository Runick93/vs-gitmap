// FR-006: translation of git results to the reasons of the "No Data" state.
import { describe, expect, it } from 'vitest';
import { GitError, classifyGitFailure } from '../../../src/git/runner';
import { checkGitVersion } from '../../../src/git/version';
import { noDataFromError, noDataFromVersion } from '../../../src/map/nodata';
import { REASON_TEXT_KEYS } from '../../../src/shared/nodata-text';
import type { NoDataReason } from '../../../src/shared/types';

function exit(stderr: string): GitError {
  return new GitError('exit', 'git failed', {
    exitCode: 128,
    stderr,
    reason: classifyGitFailure(stderr),
  });
}

describe('noDataFromError', () => {
  it.each([
    [
      'repository without commits (AC-07)',
      exit("fatal: ambiguous argument 'HEAD': unknown revision or path not in the working tree."),
      'empty',
    ],
    ['damaged repository (AC-08)', exit('fatal: bad object main'), 'corrupt'],
    [
      'not a repository anymore',
      exit('fatal: not a git repository (or any of the parent'),
      'corrupt',
    ],
    [
      'git not found (AC-09)',
      new GitError('spawn', 'could not start', { reason: 'gitNotFound' }),
      'gitNotFound',
    ],
    [
      'folder deleted from disk',
      new GitError('spawn', 'could not start', { reason: 'missing' }),
      'missing',
    ],
    [
      'reftable with an old git',
      exit('fatal: unknown repository extension found:\n\trefstorage'),
      'reftableUnsupported',
    ],
    [
      'dubious ownership',
      exit('fatal: detected dubious ownership in repository'),
      'unsafeDirectory',
    ],
  ] satisfies Array<[string, GitError, NoDataReason]>)('%s -> %s', (_label, error, reason) => {
    expect(noDataFromError(error)).toEqual({ reason });
  });

  it('maps failures it cannot classify to "corrupt" instead of throwing', () => {
    expect(noDataFromError(exit('fatal: something new'))).toEqual({ reason: 'corrupt' });
    expect(noDataFromError(new GitError('timeout', 'timed out'))).toEqual({ reason: 'corrupt' });
    expect(noDataFromError(new GitError('rejected', 'not allowed'))).toEqual({ reason: 'corrupt' });
    expect(noDataFromError(new Error('boom'))).toEqual({ reason: 'corrupt' });
    expect(noDataFromError('weird')).toEqual({ reason: 'corrupt' });
  });

  it('maps a spawn failure without reason to "gitNotFound"', () => {
    expect(noDataFromError(new GitError('spawn', 'could not start'))).toEqual({
      reason: 'gitNotFound',
    });
  });
});

describe('noDataFromVersion', () => {
  it('returns null for a supported version', () => {
    expect(noDataFromVersion(checkGitVersion({ major: 2, minor: 30, patch: 0 }))).toBeNull();
    expect(noDataFromVersion(checkGitVersion({ major: 2, minor: 46, patch: 1 }))).toBeNull();
  });

  it('reports the required and the installed version for an old git (AC-71)', () => {
    expect(noDataFromVersion(checkGitVersion({ major: 2, minor: 20, patch: 1 }))).toEqual({
      reason: 'gitTooOld',
      detail: { required: '2.30', installed: '2.20.1' },
    });
  });
});

describe('texts of the reasons', () => {
  const reasons: NoDataReason[] = [
    'empty',
    'corrupt',
    'missing',
    'gitNotFound',
    'gitTooOld',
    'reftableUnsupported',
    'unsafeDirectory',
  ];

  it('has one distinct explanation per reason', () => {
    expect(Object.keys(REASON_TEXT_KEYS).sort()).toEqual([...reasons].sort());
    expect(new Set(Object.values(REASON_TEXT_KEYS)).size).toBe(reasons.length);
  });

  it('puts the versions into the git-too-old explanation', () => {
    const text = REASON_TEXT_KEYS.gitTooOld;
    expect(text).toContain('{0}');
    expect(text).toContain('{1}');
  });
});

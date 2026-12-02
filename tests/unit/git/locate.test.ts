// FR-046: gitmap.gitPath, then git.path of the built-in Git extension, then the git on the PATH.
import { describe, expect, it } from 'vitest';
import { locateGit, type LocateDeps } from '../../../src/git/locate';

function deps(overrides: Partial<LocateDeps> = {}, existing: string[] = []): LocateDeps {
  return {
    gitmapGitPath: undefined,
    gitPathSetting: undefined,
    exists: (path) => existing.includes(path),
    ...overrides,
  };
}

describe('locateGit', () => {
  it('prefers gitmap.gitPath over everything else', () => {
    const located = locateGit(
      deps({ gitmapGitPath: '/opt/git/bin/git', gitPathSetting: '/usr/bin/git' }, ['/usr/bin/git']),
    );
    expect(located).toEqual({ path: '/opt/git/bin/git', source: 'gitmap.gitPath' });
  });

  it('uses an explicit gitmap.gitPath without fallback even if it does not exist', () => {
    const located = locateGit(
      deps({ gitmapGitPath: '/missing/git', gitPathSetting: '/usr/bin/git' }, ['/usr/bin/git']),
    );
    expect(located).toEqual({ path: '/missing/git', source: 'gitmap.gitPath' });
  });

  it('treats an empty or blank gitmap.gitPath as unset', () => {
    for (const blank of ['', '   ', undefined]) {
      expect(locateGit(deps({ gitmapGitPath: blank }))).toEqual({ path: 'git', source: 'PATH' });
    }
  });

  it('trims gitmap.gitPath', () => {
    expect(locateGit(deps({ gitmapGitPath: '  /opt/git  ' }))).toEqual({
      path: '/opt/git',
      source: 'gitmap.gitPath',
    });
  });

  it('uses git.path of the built-in Git extension when gitmap.gitPath is empty', () => {
    const located = locateGit(
      deps({ gitPathSetting: '/usr/local/bin/git' }, ['/usr/local/bin/git']),
    );
    expect(located).toEqual({ path: '/usr/local/bin/git', source: 'git.path' });
  });

  it('takes the first existing entry when git.path is a list', () => {
    const located = locateGit(
      deps({ gitPathSetting: ['/nope/git', '/second/git', '/third/git'] }, [
        '/second/git',
        '/third/git',
      ]),
    );
    expect(located).toEqual({ path: '/second/git', source: 'git.path' });
  });

  it('skips git.path entries that do not exist and falls back to the PATH', () => {
    expect(locateGit(deps({ gitPathSetting: ['/nope/git'] }))).toEqual({
      path: 'git',
      source: 'PATH',
    });
    expect(locateGit(deps({ gitPathSetting: '/nope/git' }))).toEqual({
      path: 'git',
      source: 'PATH',
    });
  });

  it('ignores non-string and blank git.path entries', () => {
    const located = locateGit(
      deps({ gitPathSetting: [null, 42, '', '  ', '/ok/git'] as unknown as string[] }, ['/ok/git']),
    );
    expect(located).toEqual({ path: '/ok/git', source: 'git.path' });
    expect(locateGit(deps({ gitPathSetting: null as unknown as string }))).toEqual({
      path: 'git',
      source: 'PATH',
    });
  });

  it('falls back to the git on the PATH when nothing is configured', () => {
    expect(locateGit(deps())).toEqual({ path: 'git', source: 'PATH' });
  });
});

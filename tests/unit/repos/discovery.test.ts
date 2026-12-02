// The list of repositories joins three sources without repeating any (FR-005, FR-007): the
// folders of the workspace, the ones the built-in Git extension detects, and the added ones.
import { describe, expect, it } from 'vitest';
import { discoverRepos, mergeRepos } from '../../../src/repos/discovery';
import type { RepoEntry } from '../../../src/shared/types';

const keyOf = (path: string): Promise<string> => Promise.resolve(path.toLowerCase());
const entry = (path: string, source: RepoEntry['source']): RepoEntry => ({
  path,
  key: path.toLowerCase(),
  name: path.slice(path.lastIndexOf('/') + 1),
  source,
});

describe('discoverRepos', () => {
  const folders = ['/w/a', '/w/b', '/w/not-a-repo'];
  const valid = new Set(['/w/a', '/w/b', '/g/c']);
  const validate = (path: string): Promise<boolean> => Promise.resolve(valid.has(path));

  it('lists the folders of the workspace that are repositories', async () => {
    const found = await discoverRepos(
      { workspaceFolders: folders, gitRepositories: [] },
      { validate, keyOf },
    );
    expect(found.map((repo) => repo.path)).toEqual(['/w/a', '/w/b']);
    expect(found.every((repo) => repo.source === 'workspace')).toBe(true);
  });

  it('adds the repositories of the Git extension and does not repeat one', async () => {
    const found = await discoverRepos(
      { workspaceFolders: folders, gitRepositories: ['/w/b', '/g/c'] },
      { validate, keyOf },
    );
    expect(found.map((repo) => repo.path)).toEqual(['/w/a', '/w/b', '/g/c']);
  });

  it('does not repeat a folder that differs only in case (the same key)', async () => {
    const found = await discoverRepos(
      { workspaceFolders: ['/w/a'], gitRepositories: ['/W/A'] },
      { validate: () => Promise.resolve(true), keyOf },
    );
    expect(found).toHaveLength(1);
  });

  it('trusts the Git extension for its repositories but still checks that they exist', async () => {
    const found = await discoverRepos(
      { workspaceFolders: [], gitRepositories: ['/gone'] },
      { validate, keyOf },
    );
    expect(found).toEqual([]);
  });

  it('works without the Git extension', async () => {
    const found = await discoverRepos(
      { workspaceFolders: ['/w/a'], gitRepositories: [] },
      { validate, keyOf },
    );
    expect(found).toHaveLength(1);
  });
});

describe('mergeRepos', () => {
  it('puts the repositories of the workspace first and then the added ones', () => {
    const merged = mergeRepos([entry('/w/a', 'workspace')], [entry('/x/z', 'added')]);
    expect(merged.map((repo) => repo.path)).toEqual(['/w/a', '/x/z']);
  });

  it('keeps one entry per repository: the workspace wins over the added one', () => {
    const merged = mergeRepos([entry('/w/a', 'workspace')], [entry('/w/a', 'added')]);
    expect(merged).toEqual([entry('/w/a', 'workspace')]);
  });

  it('keeps two repositories with the same folder name and different paths (FR-007)', () => {
    const merged = mergeRepos(
      [entry('/trabajo/app', 'workspace')],
      [entry('/personal/app', 'added')],
    );
    expect(merged.map((repo) => repo.name)).toEqual(['app', 'app']);
    expect(new Set(merged.map((repo) => repo.key)).size).toBe(2);
  });

  it('is empty without repositories (the empty state of FR-002)', () => {
    expect(mergeRepos([], [])).toEqual([]);
  });
});

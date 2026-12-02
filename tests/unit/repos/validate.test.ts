// FR-004 / AC-04 / AC-05: a folder is valid only if it directly contains `.git`.
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateRepoFolder, type ValidateFs } from '../../../src/repos/validate';

type Node = { type: 'dir' } | { type: 'file'; content: string };

function fakeFs(nodes: Record<string, Node>): ValidateFs {
  return {
    async stat(path) {
      const node = nodes[path];
      if (!node) return null;
      return { isDirectory: () => node.type === 'dir', isFile: () => node.type === 'file' };
    },
    async readText(path) {
      const node = nodes[path];
      if (!node || node.type !== 'file') throw new Error('ENOENT');
      return node.content;
    },
  };
}

const ROOT = join('/work', 'repo');
const GIT = join(ROOT, '.git');

describe('validateRepoFolder', () => {
  it('accepts a folder with a .git directory', async () => {
    const fs = fakeFs({ [ROOT]: { type: 'dir' }, [GIT]: { type: 'dir' } });
    expect(await validateRepoFolder(ROOT, fs)).toEqual({ ok: true, gitDirKind: 'dir' });
  });

  it('accepts the root of a worktree or submodule, whose .git is a file (AC-05)', async () => {
    const fs = fakeFs({
      [ROOT]: { type: 'dir' },
      [GIT]: { type: 'file', content: 'gitdir: /work/main/.git/worktrees/repo\n' },
    });
    expect(await validateRepoFolder(ROOT, fs)).toEqual({ ok: true, gitDirKind: 'file' });
  });

  it('rejects a folder without .git (AC-04)', async () => {
    const fs = fakeFs({ [ROOT]: { type: 'dir' } });
    expect(await validateRepoFolder(ROOT, fs)).toEqual({ ok: false, reason: 'notRepository' });
  });

  it('rejects a subfolder even when a parent folder is a repository (AC-04)', async () => {
    const sub = join(ROOT, 'src');
    const fs = fakeFs({ [ROOT]: { type: 'dir' }, [GIT]: { type: 'dir' }, [sub]: { type: 'dir' } });
    expect(await validateRepoFolder(sub, fs)).toEqual({ ok: false, reason: 'notRepository' });
  });

  it('rejects a .git file that is not a gitdir pointer', async () => {
    const fs = fakeFs({ [ROOT]: { type: 'dir' }, [GIT]: { type: 'file', content: 'hello' } });
    expect(await validateRepoFolder(ROOT, fs)).toEqual({ ok: false, reason: 'notRepository' });
  });

  it('rejects an unreadable .git file', async () => {
    const fs: ValidateFs = {
      async stat(path) {
        return path === ROOT
          ? { isDirectory: () => true, isFile: () => false }
          : { isDirectory: () => false, isFile: () => true };
      },
      async readText() {
        throw new Error('EACCES');
      },
    };
    expect(await validateRepoFolder(ROOT, fs)).toEqual({ ok: false, reason: 'notRepository' });
  });

  it('rejects a path that does not exist', async () => {
    expect(await validateRepoFolder(ROOT, fakeFs({}))).toEqual({ ok: false, reason: 'notFound' });
  });

  it('rejects a path that is a file, not a folder', async () => {
    const fs = fakeFs({ [ROOT]: { type: 'file', content: 'x' } });
    expect(await validateRepoFolder(ROOT, fs)).toEqual({ ok: false, reason: 'notFolder' });
  });

  it('rejects a bare repository folder (no .git inside)', async () => {
    const fs = fakeFs({
      [ROOT]: { type: 'dir' },
      [join(ROOT, 'HEAD')]: { type: 'file', content: 'ref: refs/heads/main' },
      [join(ROOT, 'objects')]: { type: 'dir' },
    });
    expect(await validateRepoFolder(ROOT, fs)).toEqual({ ok: false, reason: 'notRepository' });
  });
});

// FR-005 / AC-06: identity of a repository by its normalized path.
import { mkdirSync, mkdtempSync, symlinkSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { repoKey, type PathKeyDeps } from '../../../src/repos/path-key';

function deps(platform: NodeJS.Platform, links: Record<string, string> = {}): PathKeyDeps {
  return { platform, realpath: async (path) => links[path] ?? path };
}

describe('repoKey', () => {
  it('ignores case and trailing separators on Windows (AC-06)', async () => {
    const win = deps('win32');
    const a = await repoKey('C:\\Repos\\Proyecto', win);
    expect(await repoKey('c:\\repos\\proyecto\\', win)).toBe(a);
    expect(await repoKey('c:/repos/proyecto/', win)).toBe(a);
    expect(await repoKey('C:\\REPOS\\PROYECTO\\\\', win)).toBe(a);
  });

  it('ignores case on macOS but keeps it on Linux', async () => {
    const mac = deps('darwin');
    expect(await repoKey('/Users/Ada/Repo', mac)).toBe(await repoKey('/users/ada/repo/', mac));
    const linux = deps('linux');
    expect(await repoKey('/home/Ada/repo', linux)).not.toBe(await repoKey('/home/ada/repo', linux));
  });

  it('strips trailing separators but keeps a root', async () => {
    expect(await repoKey('/home/ada/repo//', deps('linux'))).toBe('/home/ada/repo');
    expect(await repoKey('/', deps('linux'))).toBe('/');
    expect(await repoKey('C:\\', deps('win32'))).toBe('c:\\');
  });

  it('collapses dot segments and double separators', async () => {
    expect(await repoKey('/home/ada/./x/../repo', deps('linux'))).toBe('/home/ada/repo');
    expect(await repoKey('C:\\a\\\\b\\.\\c', deps('win32'))).toBe('c:\\a\\b\\c');
  });

  it('resolves links through realpath', async () => {
    const linux = deps('linux', { '/home/ada/link': '/data/real/repo' });
    expect(await repoKey('/home/ada/link', linux)).toBe('/data/real/repo');
  });

  it('falls back to the normalized path when realpath fails (folder gone)', async () => {
    const failing: PathKeyDeps = {
      platform: 'linux',
      realpath: async () => {
        throw new Error('ENOENT');
      },
    };
    expect(await repoKey('/gone/repo/', failing)).toBe('/gone/repo');
  });
});

describe('repoKey on the real file system', () => {
  const created: string[] = [];
  afterEach(async () => {
    for (const dir of created.splice(0)) await rm(dir, { recursive: true, force: true });
  });

  function temp(): string {
    const dir = mkdtempSync(join(tmpdir(), 'gitmap-key-'));
    created.push(dir);
    return dir;
  }

  it('gives the same key to a folder and to a link that points to it', async () => {
    const root = temp();
    const target = join(root, 'real');
    mkdirSync(target);
    const link = join(root, 'link');
    symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');
    expect(await repoKey(link)).toBe(await repoKey(target));
  });

  it.runIf(process.platform === 'win32' || process.platform === 'darwin')(
    'gives the same key to different spellings of the same folder',
    async () => {
      const dir = temp();
      expect(await repoKey(dir.toUpperCase())).toBe(await repoKey(dir.toLowerCase() + '/'));
    },
  );
});

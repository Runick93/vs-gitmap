// AC-16 helper: the snapshot used by every integration test that opens a repository.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { assertUnchanged, diffSnapshots, takeSnapshot } from '../../integration/helpers/readonly';

let dir: string;

function git(...args: string[]): void {
  execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args], {
    cwd: dir,
    stdio: 'ignore',
  });
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'gitmap-readonly-'));
  git('init', '-q', '-b', 'main');
  writeFileSync(join(dir, 'a.txt'), 'one\n');
  mkdirSync(join(dir, 'sub'));
  writeFileSync(join(dir, 'sub', 'b.txt'), 'two\n');
  git('add', '.');
  git('commit', '-q', '-m', 'init');
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('takeSnapshot and diffSnapshots', () => {
  it('reports no differences for two snapshots of an untouched repository', async () => {
    const before = await takeSnapshot(dir);
    const after = await takeSnapshot(dir);
    expect(diffSnapshots(before, after)).toEqual({
      created: [],
      modified: [],
      deleted: [],
      touched: [],
      statusChanged: false,
    });
    expect(() => assertUnchanged(before, after)).not.toThrow();
  });

  it('records files of both .git and the working tree', async () => {
    const snapshot = await takeSnapshot(dir);
    const paths = [...snapshot.entries.keys()];
    expect(paths).toContain('a.txt');
    expect(paths).toContain('sub/b.txt');
    expect(paths).toContain('.git/HEAD');
    expect(paths.some((p) => p.startsWith('.git/objects/'))).toBe(true);
  });

  it('detects a created file', async () => {
    const before = await takeSnapshot(dir);
    writeFileSync(join(dir, 'new.txt'), 'x');
    const diff = diffSnapshots(before, await takeSnapshot(dir));
    expect(diff.created).toContain('new.txt');
    expect(diff.statusChanged).toBe(true);
  });

  it('detects a file created inside .git', async () => {
    const before = await takeSnapshot(dir);
    writeFileSync(join(dir, '.git', 'index.lock'), '');
    const diff = diffSnapshots(before, await takeSnapshot(dir));
    expect(diff.created).toContain('.git/index.lock');
  });

  it('detects modified content even when size and date are preserved', async () => {
    const file = join(dir, 'a.txt');
    const before = await takeSnapshot(dir);
    const stat = before.entries.get('a.txt');
    writeFileSync(file, 'ONE\n');
    const seconds = (stat?.mtimeMs ?? 0) / 1000;
    utimesSync(file, seconds, seconds);
    const diff = diffSnapshots(before, await takeSnapshot(dir));
    expect(diff.modified).toContain('a.txt');
  });

  it('detects a deleted file', async () => {
    const before = await takeSnapshot(dir);
    unlinkSync(join(dir, 'sub', 'b.txt'));
    const diff = diffSnapshots(before, await takeSnapshot(dir));
    expect(diff.deleted).toContain('sub/b.txt');
  });

  it('detects a changed date with unchanged content', async () => {
    const before = await takeSnapshot(dir);
    const future = Date.now() / 1000 + 3600;
    utimesSync(join(dir, 'a.txt'), future, future);
    const diff = diffSnapshots(before, await takeSnapshot(dir));
    expect(diff.touched).toContain('a.txt');
    expect(diff.modified).not.toContain('a.txt');
  });

  it('captures git status and flags a difference', async () => {
    const clean = await takeSnapshot(dir);
    expect(clean.status).toBe('');
    writeFileSync(join(dir, 'a.txt'), 'changed\n');
    const dirty = await takeSnapshot(dir);
    expect(dirty.status).toContain('a.txt');
    expect(diffSnapshots(clean, dirty).statusChanged).toBe(true);
  });
});

describe('assertUnchanged', () => {
  it('throws listing every difference', async () => {
    const before = await takeSnapshot(dir);
    writeFileSync(join(dir, 'new.txt'), 'x');
    unlinkSync(join(dir, 'a.txt'));
    const after = await takeSnapshot(dir);
    expect(() => assertUnchanged(before, after)).toThrowError(/new\.txt/);
    expect(() => assertUnchanged(before, after)).toThrowError(/a\.txt/);
  });
});

// Read-only guarantee (AC-16, constitution principle I): a recursive snapshot of `.git` and the
// working tree (paths, sizes, dates and content) plus `git status`, compared before and after.
// Must not import `vscode`: it is also used by the unit tests.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, readFile, readdir, readlink } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface FileRecord {
  size: number;
  mtimeMs: number;
  /** SHA-256 of the content (or of the link target); `dir` for directories. */
  hash: string;
}

export interface ReadOnlySnapshot {
  /** Relative path (with `/`) to record. Directories end with `/`. */
  entries: Map<string, FileRecord>;
  /** `git status --porcelain=v1 -z --untracked-files=all`, with optional locks disabled. */
  status: string;
}

export interface SnapshotDiff {
  created: string[];
  modified: string[];
  deleted: string[];
  /** Same content, different date. */
  touched: string[];
  statusChanged: boolean;
}

async function walk(root: string, relative: string, out: Map<string, FileRecord>): Promise<void> {
  const absolute = relative === '' ? root : join(root, relative);
  const children = await readdir(absolute, { withFileTypes: true });
  for (const child of children) {
    const childRelative = relative === '' ? child.name : `${relative}/${child.name}`;
    const childAbsolute = join(root, childRelative);
    const stat = await lstat(childAbsolute);
    if (stat.isDirectory()) {
      out.set(`${childRelative}/`, { size: 0, mtimeMs: 0, hash: 'dir' });
      await walk(root, childRelative, out);
    } else if (stat.isSymbolicLink()) {
      const target = await readlink(childAbsolute);
      out.set(childRelative, {
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        hash: createHash('sha256').update(`link:${target}`).digest('hex'),
      });
    } else {
      const content = await readFile(childAbsolute);
      out.set(childRelative, {
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        hash: createHash('sha256').update(content).digest('hex'),
      });
    }
  }
}

async function readStatus(dir: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync(
      'git',
      ['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--untracked-files=all'],
      { cwd: dir, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }, maxBuffer: 64 * 1024 * 1024 },
    );
    return stdout;
  } catch {
    return '';
  }
}

export async function takeSnapshot(dir: string): Promise<ReadOnlySnapshot> {
  const entries = new Map<string, FileRecord>();
  await walk(dir, '', entries);
  return { entries, status: await readStatus(dir) };
}

export function diffSnapshots(before: ReadOnlySnapshot, after: ReadOnlySnapshot): SnapshotDiff {
  const diff: SnapshotDiff = {
    created: [],
    modified: [],
    deleted: [],
    touched: [],
    statusChanged: before.status !== after.status,
  };
  for (const [path, record] of after.entries) {
    const previous = before.entries.get(path);
    if (!previous) diff.created.push(path);
    else if (previous.hash !== record.hash || previous.size !== record.size)
      diff.modified.push(path);
    else if (previous.mtimeMs !== record.mtimeMs) diff.touched.push(path);
  }
  for (const path of before.entries.keys()) {
    if (!after.entries.has(path)) diff.deleted.push(path);
  }
  return diff;
}

export function isUnchanged(diff: SnapshotDiff): boolean {
  return (
    diff.created.length === 0 &&
    diff.modified.length === 0 &&
    diff.deleted.length === 0 &&
    diff.touched.length === 0 &&
    !diff.statusChanged
  );
}

/** Throws, listing every difference, when the repository changed (AC-16). */
export function assertUnchanged(before: ReadOnlySnapshot, after: ReadOnlySnapshot): void {
  const diff = diffSnapshots(before, after);
  if (isUnchanged(diff)) return;
  const lines = ['The repository changed during the test (it must be read-only):'];
  for (const [label, paths] of [
    ['created', diff.created],
    ['modified', diff.modified],
    ['deleted', diff.deleted],
    ['date changed', diff.touched],
  ] as const) {
    for (const path of paths) lines.push(`  ${label}: ${path}`);
  }
  if (diff.statusChanged) lines.push('  git status output changed');
  throw new Error(lines.join('\n'));
}

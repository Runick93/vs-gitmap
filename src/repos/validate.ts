// Folder validation (FR-004): a repository root contains `.git` directly, as a directory or,
// in worktrees and submodules, as a file that points to the real git directory.
// Must not import `vscode`.
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { GitDirKind } from '../shared/types';

export interface ValidateFs {
  /** Null when the path does not exist. */
  stat(path: string): Promise<{ isDirectory(): boolean; isFile(): boolean } | null>;
  readText(path: string): Promise<string>;
}

export type ValidateResult =
  | { ok: true; gitDirKind: GitDirKind }
  | { ok: false; reason: 'notFound' | 'notFolder' | 'notRepository' };

export const realFs: ValidateFs = {
  async stat(path) {
    try {
      return await stat(path);
    } catch {
      return null;
    }
  },
  readText: (path) => readFile(path, 'utf8'),
};

/** Looks only at `folder` itself, never at its parents: a subfolder is not a repository root. */
export async function validateRepoFolder(
  folder: string,
  fs: ValidateFs = realFs,
): Promise<ValidateResult> {
  const info = await fs.stat(folder);
  if (!info) return { ok: false, reason: 'notFound' };
  if (!info.isDirectory()) return { ok: false, reason: 'notFolder' };

  const gitPath = join(folder, '.git');
  const git = await fs.stat(gitPath);
  if (git?.isDirectory()) return { ok: true, gitDirKind: 'dir' };
  if (git?.isFile()) {
    try {
      const content = await fs.readText(gitPath);
      if (/^gitdir:\s*\S/.test(content)) return { ok: true, gitDirKind: 'file' };
    } catch {
      // Unreadable: not usable as a repository.
    }
  }
  return { ok: false, reason: 'notRepository' };
}

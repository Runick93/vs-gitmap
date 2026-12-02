// Parsers of `git diff-tree -r -M -z` for the list of changed files (FR-027 to FR-030).
// This module must not import `vscode` or Node modules.
import type { ChangedFile, FileStatus } from '../../shared/types';

const SUBMODULE_MODE = '160000';
const ZERO_OID = /^0+$/;
const NUMSTAT_ENTRY = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/;

function oid(value: string | undefined): string | null {
  return value === undefined || value === '' || ZERO_OID.test(value) ? null : value;
}

function statusOf(letter: string): FileStatus | null {
  switch (letter) {
    case 'A':
      return 'A';
    case 'D':
      return 'D';
    case 'R':
    case 'C':
      return 'R';
    case 'M':
    case 'T':
      return 'M';
    default:
      return null;
  }
}

/** The paths with binary content, from `--numstat -z` (`-` in both columns). */
function binaryPaths(numstat: string): Set<string> {
  const binary = new Set<string>();
  const tokens = numstat.split('\0');
  for (let i = 0; i < tokens.length; i++) {
    const match = NUMSTAT_ENTRY.exec(tokens[i] ?? '');
    if (!match) continue;
    let path = match[3] ?? '';
    if (path === '') {
      // A rename: the next two tokens are the old and the new path.
      path = tokens[i + 2] ?? '';
      i += 2;
    }
    if (match[1] === '-' && match[2] === '-' && path !== '') binary.add(path);
  }
  return binary;
}

/**
 * Reads `--raw -z` and `--numstat -z`. Submodules and changes that only change the permissions
 * are left out (they have no text diff); binary files are kept with `binary: true` so the caller
 * decides. Symbolic links are text.
 */
export function parseChanges(raw: string, numstat: string): ChangedFile[] {
  const binary = binaryPaths(numstat);
  const tokens = raw.split('\0');
  const files: ChangedFile[] = [];
  let i = 0;
  while (i < tokens.length) {
    const meta = tokens[i++] ?? '';
    // `git diff-tree <commit>` starts with the commit id: anything that is not an entry is skipped.
    if (!meta.startsWith(':')) continue;
    const [oldMode, newMode, oldOid, newOid, code] = meta.slice(1).split(' ');
    const letter = (code ?? '').charAt(0);
    const status = statusOf(letter);
    const first = tokens[i++];
    const renamed = letter === 'R' || letter === 'C';
    const second = renamed ? tokens[i++] : undefined;
    if (status === null || first === undefined || first === '') continue;
    if (oldMode === SUBMODULE_MODE || newMode === SUBMODULE_MODE) continue;
    // Same content and only a different mode: nothing to show.
    if (letter === 'M' && oldOid === newOid && oldMode !== newMode) continue;
    const path = renamed ? (second ?? '') : first;
    if (path === '') continue;
    files.push({
      path,
      oldPath: renamed ? first : null,
      status,
      oldOid: oid(oldOid),
      newOid: oid(newOid),
      binary: binary.has(path),
    });
  }
  return files;
}

// Logging that never reveals paths outside the repositories in use.
// This module must not import `vscode` or Node modules.
import type { LogLevel } from './protocol';

export interface Logger {
  debug(message: string): void;
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

// A Windows path (`C:\a\b`, `c:/a/b`) or an absolute POSIX path with at least two segments.
// The lookbehind keeps `and/or`, `1/2`, and `https://host/path` out.
const PATH_PATTERN =
  /(?<!\w)[A-Za-z]:[\\/][^\s"'<>|:*?]+|(?<![\w.:/])\/(?:[^\s"'<>|:*?/]+\/)+[^\s"'<>|:*?/]*/g;

function normalize(path: string): string {
  const slashed = path.replaceAll('\\', '/').replace(/\/+$/, '');
  return /^[A-Za-z]:/.test(slashed) ? slashed.toLowerCase() : slashed;
}

function isInside(path: string, roots: readonly string[]): boolean {
  const candidate = normalize(path);
  return roots.some((root) => {
    const base = normalize(root);
    return base !== '' && (candidate === base || candidate.startsWith(`${base}/`));
  });
}

/** Replaces every absolute path that is not inside one of `allowedRoots` with `<path>`. */
export function redactPaths(text: string, allowedRoots: readonly string[]): string {
  return text.replace(PATH_PATTERN, (match) => (isInside(match, allowedRoots) ? match : '<path>'));
}

const AUTHOR_LINE = /\b(author|committer|co-authored-by):[^\n]*/gi;
const EMAIL = /[^\s<>@"']+@[^\s<>@"']+\.[^\s<>@"']+/g;

/** Drops author, committer and co-author lines and any email address (FR-044). */
export function redactAuthors(text: string): string {
  return text.replace(AUTHOR_LINE, '$1: <redacted>').replace(EMAIL, '<email>');
}

/** `write` receives finished lines; `getRoots` returns the repository folders at call time. */
export function createLogger(
  write: (line: string) => void,
  getRoots: () => readonly string[],
): Logger {
  const log =
    (level: LogLevel) =>
    (message: string): void =>
      write(`[${level}] ${redactAuthors(redactPaths(message, getRoots()))}`);
  return { debug: log('debug'), info: log('info'), warn: log('warn'), error: log('error') };
}

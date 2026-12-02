// `git --version` parsing and the minimums of FR-006 (git 2.30; reftable from 2.45).
import { runGit, type GitResult, type RunGitOptions } from './runner';

export interface GitVersion {
  major: number;
  minor: number;
  patch: number;
}

export const MIN_GIT_VERSION: GitVersion = { major: 2, minor: 30, patch: 0 };
export const REFTABLE_MIN_VERSION: GitVersion = { major: 2, minor: 45, patch: 0 };

export type VersionCheck =
  { ok: true } | { ok: false; reason: 'gitTooOld'; required: string; installed: string };

export function parseGitVersion(output: string): GitVersion | null {
  const match = /git version (\d+)\.(\d+)(?:\.(\d+))?/.exec(output);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: match[3] === undefined ? 0 : Number(match[3]),
  };
}

export function compareVersions(a: GitVersion, b: GitVersion): number {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}

export function formatVersion(version: GitVersion): string {
  return `${version.major}.${version.minor}.${version.patch}`;
}

export function checkGitVersion(version: GitVersion): VersionCheck {
  if (compareVersions(version, MIN_GIT_VERSION) >= 0) return { ok: true };
  return {
    ok: false,
    reason: 'gitTooOld',
    required: `${MIN_GIT_VERSION.major}.${MIN_GIT_VERSION.minor}`,
    installed: formatVersion(version),
  };
}

export function supportsReftable(version: GitVersion): boolean {
  return compareVersions(version, REFTABLE_MIN_VERSION) >= 0;
}

/** Runs `git --version`; returns null when the output cannot be parsed. */
export async function readGitVersion(
  options: RunGitOptions,
  run: (args: readonly string[], options: RunGitOptions) => Promise<GitResult> = runGit,
): Promise<GitVersion | null> {
  const result = await run(['--version'], options);
  return parseGitVersion(result.stdout.toString('utf8'));
}

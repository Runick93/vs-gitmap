// The list of repositories (FR-007): the folders of the workspace and the ones the built-in Git
// extension detects, joined with the ones added by hand, without repeating any (FR-005).
// Must not import `vscode`.
import { basename } from 'node:path';
import type { RepoEntry } from '../shared/types';

export interface DiscoverySources {
  /** Folders of the workspace (only the ones that are repository roots are listed). */
  workspaceFolders: readonly string[];
  /** Roots of the repositories the built-in Git extension knows; empty if it is not active. */
  gitRepositories: readonly string[];
}

export interface DiscoveryDeps {
  /** Whether the folder is the root of a repository (FR-004). */
  validate(path: string): Promise<boolean>;
  keyOf(path: string): Promise<string>;
}

/** The repositories of the workspace and of the Git extension, once each. */
export async function discoverRepos(
  sources: DiscoverySources,
  deps: DiscoveryDeps,
): Promise<RepoEntry[]> {
  const entries: RepoEntry[] = [];
  const seen = new Set<string>();
  for (const path of [...sources.workspaceFolders, ...sources.gitRepositories]) {
    if (!(await deps.validate(path))) continue;
    const key = await deps.keyOf(path);
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({ path, key, name: basename(path) || path, source: 'workspace' });
  }
  return entries;
}

/** Discovered repositories first, then the added ones; a repository is listed once. */
export function mergeRepos(
  discovered: readonly RepoEntry[],
  added: readonly RepoEntry[],
): RepoEntry[] {
  const merged: RepoEntry[] = [];
  const seen = new Set<string>();
  for (const entry of [...discovered, ...added]) {
    if (seen.has(entry.key)) continue;
    seen.add(entry.key);
    merged.push(entry);
  }
  return merged;
}

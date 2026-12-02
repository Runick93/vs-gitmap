// Repositories added by hand ("Open Folder"), kept in the storage of VS Code
// (data-model.md `Persisted.gitmap.addedRepos`): one list per environment (local or remote).
// Must not import `vscode`.
import { basename } from 'node:path';
import type { RepoEntry } from '../shared/types';
import { repoKey } from './path-key';

export const ADDED_REPOS_KEY = 'gitmap.addedRepos';

/** The part of `vscode.Memento` that the store uses. */
export interface KeyValueStore {
  get<T>(key: string, defaultValue: T): T;
  update(key: string, value: unknown): PromiseLike<void>;
}

export class RepoStore {
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly storage: KeyValueStore,
    private readonly keyOf: (path: string) => Promise<string> = repoKey,
  ) {}

  private paths(): string[] {
    const stored = this.storage.get<unknown>(ADDED_REPOS_KEY, []);
    return Array.isArray(stored)
      ? stored.filter((item): item is string => typeof item === 'string' && item !== '')
      : [];
  }

  private async entry(path: string): Promise<RepoEntry> {
    return { path, key: await this.keyOf(path), name: basename(path) || path, source: 'added' };
  }

  async list(): Promise<RepoEntry[]> {
    const entries: RepoEntry[] = [];
    const seen = new Set<string>();
    for (const path of this.paths()) {
      const entry = await this.entry(path);
      if (seen.has(entry.key)) continue;
      seen.add(entry.key);
      entries.push(entry);
    }
    return entries;
  }

  /** Adds the folder unless the same repository is already there (same key). */
  async add(path: string): Promise<{ entry: RepoEntry; added: boolean }> {
    const entry = await this.entry(path);
    const existing = (await this.list()).find((item) => item.key === entry.key);
    if (existing) return { entry: existing, added: false };
    await this.storage.update(ADDED_REPOS_KEY, [...this.paths(), path]);
    this.notify();
    return { entry, added: true };
  }

  async remove(key: string): Promise<boolean> {
    const kept: string[] = [];
    let removed = false;
    for (const path of this.paths()) {
      if ((await this.keyOf(path)) === key) removed = true;
      else kept.push(path);
    }
    if (removed) {
      await this.storage.update(ADDED_REPOS_KEY, kept);
      this.notify();
    }
    return removed;
  }

  async clear(): Promise<void> {
    await this.storage.update(ADDED_REPOS_KEY, []);
    this.notify();
  }

  onDidChange(listener: () => void): { dispose(): void } {
    this.listeners.add(listener);
    return { dispose: () => this.listeners.delete(listener) };
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener();
  }
}

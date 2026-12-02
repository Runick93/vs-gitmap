// FR-005 / FR-007: the list of added repositories, without duplicates, per environment.
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADDED_REPOS_KEY, RepoStore, type KeyValueStore } from '../../../src/repos/repo-store';

function memory(
  initial: Record<string, unknown> = {},
): KeyValueStore & { data: Record<string, unknown> } {
  const data = { ...initial };
  return {
    data,
    get: <T>(key: string, fallback: T): T => (key in data ? (data[key] as T) : fallback),
    update: async (key, value) => {
      data[key] = value;
    },
  };
}

// A case-insensitive file system, like Windows and macOS.
const keyOf = async (path: string): Promise<string> => path.toLowerCase().replace(/[\\/]+$/, '');

describe('RepoStore', () => {
  it('starts empty', async () => {
    expect(await new RepoStore(memory(), keyOf).list()).toEqual([]);
  });

  it('adds a folder, names it after its folder and remembers it', async () => {
    const storage = memory();
    const store = new RepoStore(storage, keyOf);
    // Built with the separator of the platform, since the name comes from the last segment.
    const folder = join('C:', 'Repos', 'Proyecto');
    const { entry, added } = await store.add(folder);
    expect(added).toBe(true);
    expect(entry).toEqual({
      path: folder,
      key: folder.toLowerCase(),
      name: 'Proyecto',
      source: 'added',
    });
    expect(storage.data[ADDED_REPOS_KEY]).toEqual([folder]);
    expect(await new RepoStore(storage, keyOf).list()).toEqual([entry]);
  });

  it('does not duplicate the same repository spelled differently (AC-06)', async () => {
    const store = new RepoStore(memory(), keyOf);
    const first = await store.add('C:\\Repos\\Proyecto');
    const second = await store.add('c:\\repos\\proyecto\\');
    expect(second.added).toBe(false);
    expect(second.entry).toEqual(first.entry);
    expect(await store.list()).toHaveLength(1);
  });

  it('keeps the order of insertion', async () => {
    const store = new RepoStore(memory(), keyOf);
    await store.add('/b/two');
    await store.add('/a/one');
    expect((await store.list()).map((e) => e.name)).toEqual(['two', 'one']);
  });

  it('removes by key', async () => {
    const store = new RepoStore(memory(), keyOf);
    const { entry } = await store.add('/a/one');
    await store.add('/a/two');
    expect(await store.remove(entry.key)).toBe(true);
    expect((await store.list()).map((e) => e.name)).toEqual(['two']);
    expect(await store.remove(entry.key)).toBe(false);
  });

  it('ignores corrupt stored data', async () => {
    expect(await new RepoStore(memory({ [ADDED_REPOS_KEY]: 'nope' }), keyOf).list()).toEqual([]);
    const mixed = memory({ [ADDED_REPOS_KEY]: ['/a/one', 3, null, '', '/a/ONE/'] });
    expect((await new RepoStore(mixed, keyOf).list()).map((e) => e.name)).toEqual(['one']);
  });

  it('notifies changes, but not a duplicate add', async () => {
    const store = new RepoStore(memory(), keyOf);
    let changes = 0;
    const subscription = store.onDidChange(() => changes++);
    await store.add('/a/one');
    await store.add('/a/ONE');
    expect(changes).toBe(1);
    await store.clear();
    expect(changes).toBe(2);
    subscription.dispose();
    await store.add('/a/two');
    expect(changes).toBe(2);
  });
});

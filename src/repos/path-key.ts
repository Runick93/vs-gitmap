// Identity of a repository (data-model.md `Repo.key`, FR-005): the real path, without trailing
// separators, in lower case on Windows and macOS. Must not import `vscode`.
import { realpath } from 'node:fs';
import * as nodePath from 'node:path';

export interface PathKeyDeps {
  platform: NodeJS.Platform;
  realpath(path: string): Promise<string>;
}

const defaultDeps: PathKeyDeps = {
  platform: process.platform,
  realpath: (path) =>
    new Promise((resolve, reject) => {
      realpath.native(path, (error, resolved) => (error ? reject(error) : resolve(resolved)));
    }),
};

function stripExtendedPrefix(path: string): string {
  if (path.startsWith('\\\\?\\UNC\\')) return `\\\\${path.slice(8)}`;
  if (path.startsWith('\\\\?\\')) return path.slice(4);
  return path;
}

/** Key of the repository at `path`. A path that cannot be resolved (deleted folder) still gets one. */
export async function repoKey(path: string, deps: PathKeyDeps = defaultDeps): Promise<string> {
  const flavour = deps.platform === 'win32' ? nodePath.win32 : nodePath.posix;
  let resolved = path;
  try {
    resolved = await deps.realpath(path);
  } catch {
    // The folder may be gone: keep the path as given.
  }
  let normalized = flavour.normalize(
    deps.platform === 'win32' ? stripExtendedPrefix(resolved) : resolved,
  );
  const root = flavour.parse(normalized).root;
  while (normalized.length > root.length && normalized.endsWith(flavour.sep)) {
    normalized = normalized.slice(0, -1);
  }
  return deps.platform === 'win32' || deps.platform === 'darwin'
    ? normalized.toLowerCase()
    : normalized;
}

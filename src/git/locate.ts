// Where is `git`? gitmap.gitPath, then `git.path` of the built-in Git extension, then the PATH
// (FR-046). Pure: the VS Code settings are read by the caller and passed in.

export interface LocateDeps {
  /** Value of the `gitmap.gitPath` setting. */
  gitmapGitPath: string | undefined;
  /** Value of the `git.path` setting of the built-in Git extension (string or list). */
  gitPathSetting: string | readonly string[] | null | undefined;
  exists(path: string): boolean;
}

export interface LocatedGit {
  path: string;
  source: 'gitmap.gitPath' | 'git.path' | 'PATH';
}

function clean(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

export function locateGit(deps: LocateDeps): LocatedGit {
  const explicit = clean(deps.gitmapGitPath);
  // An explicit setting is used as is: if it is wrong, the user sees "git not found" and can fix it.
  if (explicit) return { path: explicit, source: 'gitmap.gitPath' };

  const setting = deps.gitPathSetting;
  const candidates = Array.isArray(setting) ? setting : [setting];
  for (const candidate of candidates) {
    const path = clean(candidate);
    if (path && deps.exists(path)) return { path, source: 'git.path' };
  }

  return { path: 'git', source: 'PATH' };
}

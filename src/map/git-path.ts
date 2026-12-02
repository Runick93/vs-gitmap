// Reads the VS Code settings that say where `git` is (FR-046): `gitmap.gitPath`, then `git.path`
// of the built-in Git extension, then the PATH. Read on every use, so a change takes effect at once.
import { existsSync } from 'node:fs';
import * as vscode from 'vscode';
import { locateGit } from '../git/locate';

export function resolveGitPath(): string {
  return locateGit({
    gitmapGitPath: vscode.workspace.getConfiguration('gitmap').get<string>('gitPath'),
    gitPathSetting: vscode.workspace.getConfiguration('git').get<string | string[]>('path'),
    exists: existsSync,
  }).path;
}

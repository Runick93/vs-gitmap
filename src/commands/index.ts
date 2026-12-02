// Commands of the extension. Each one is registered here and declared in package.json.
import * as vscode from 'vscode';
import type { MapPanels } from '../map/map-panel';
import { repoKey } from '../repos/path-key';
import type { RepoStore } from '../repos/repo-store';
import { validateRepoFolder } from '../repos/validate';
import type { Logger } from '../shared/log';
import type { OpenFolderResult, RepoEntry } from '../shared/types';
import { OPEN_CHANGED_FILE_COMMAND, type ChangesViewHandle } from '../views/changes-view';
import { OPEN_ENTRY_COMMAND } from '../views/repositories-view';

export interface CommandDeps {
  store: RepoStore;
  panels: MapPanels;
  changes: ChangesViewHandle;
  logger: Logger;
}

function rejectionMessage(
  reason: 'notFound' | 'notFolder' | 'notRepository',
  path: string,
): string {
  switch (reason) {
    case 'notFound':
      return vscode.l10n.t('The folder "{0}" does not exist.', path);
    case 'notFolder':
      return vscode.l10n.t('"{0}" is not a folder.', path);
    case 'notRepository':
      return vscode.l10n.t(
        'The folder "{0}" is not the root of a Git repository. Only folders that directly contain .git can be opened.',
        path,
      );
  }
}

/** "Open Folder" (FR-003 to FR-005): picks a folder, validates it, lists it and opens its map. */
async function openFolder(deps: CommandDeps, argument?: unknown): Promise<OpenFolderResult> {
  let uri = argument instanceof vscode.Uri ? argument : undefined;
  if (!uri) {
    // The dialog of the environment where the extension runs (the remote one in WSL, SSH...).
    const picked = await vscode.window.showOpenDialog({
      canSelectFiles: false,
      canSelectFolders: true,
      canSelectMany: false,
      openLabel: vscode.l10n.t('Open Folder'),
    });
    uri = picked?.[0];
    if (!uri) return { outcome: 'cancelled' };
  }

  const path = uri.scheme === 'file' ? uri.fsPath : undefined;
  const validation = path
    ? await validateRepoFolder(path)
    : { ok: false as const, reason: 'notFound' as const };
  if (!validation.ok) {
    void vscode.window.showErrorMessage(
      rejectionMessage(validation.reason, path ?? uri.toString()),
    );
    return { outcome: 'rejected', reason: validation.reason };
  }

  const { entry } = await deps.store.add(path as string);
  const outcome = deps.panels.show(entry);
  return { outcome, key: entry.key };
}

export function registerCommands(deps: CommandDeps): vscode.Disposable {
  return vscode.Disposable.from(
    vscode.commands.registerCommand('gitmap.openFolder', (argument?: unknown) =>
      openFolder(deps, argument),
    ),
    vscode.commands.registerCommand('gitmap.refresh', () => deps.panels.refresh()),
    vscode.commands.registerCommand('gitmap.findCommit', () => deps.panels.command('find')),
    vscode.commands.registerCommand('gitmap.fitView', () => deps.panels.command('fit')),
    vscode.commands.registerCommand('gitmap.resetView', () => deps.panels.command('reset')),
    vscode.commands.registerCommand('gitmap.openChanges', async () => {
      const selection = deps.panels.selection();
      if (!selection) {
        void vscode.window.showInformationMessage(
          vscode.l10n.t('Select a commit on the map first.'),
        );
        return;
      }
      await deps.changes.controller.open(selection.entry, selection.hash);
    }),
    vscode.commands.registerCommand(OPEN_CHANGED_FILE_COMMAND, (path: unknown) =>
      typeof path === 'string' ? deps.changes.openFile(path) : undefined,
    ),
    vscode.commands.registerCommand('gitmap.closeAllMaps', () => deps.panels.closeAll()),
    vscode.commands.registerCommand('gitmap.removeRepo', async (entry?: RepoEntry) => {
      // "Remove from list" is for the repositories added by hand; their map closes with them.
      if (!entry || typeof entry.key !== 'string' || entry.source !== 'added') return;
      deps.panels.close(entry.key);
      await deps.store.remove(entry.key);
    }),
    vscode.commands.registerCommand('gitmap.pickParent', () => deps.changes.pickParent()),
    vscode.commands.registerCommand(OPEN_ENTRY_COMMAND, async (entry: RepoEntry) => {
      // The list may hold a folder that was moved: compute the key again to find the open map.
      deps.panels.show({ ...entry, key: entry.key || (await repoKey(entry.path)) });
    }),
  );
}

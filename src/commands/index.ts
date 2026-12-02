// Commands of the extension. Each one is registered here and declared in package.json.
import * as vscode from 'vscode';
import type { MapPanels } from '../map/map-panel';
import type { RepoCatalog } from '../repos/catalog';
import { repoKey } from '../repos/path-key';
import type { RepoStore } from '../repos/repo-store';
import { validateRepoFolder } from '../repos/validate';
import type { Logger } from '../shared/log';
import type { OpenFolderResult, RepoEntry } from '../shared/types';
import { OPEN_CHANGED_FILE_COMMAND, type ChangesViewHandle } from '../views/changes-view';
import { OPEN_ENTRY_COMMAND } from '../views/repositories-view';

export interface CommandDeps {
  store: RepoStore;
  catalog: RepoCatalog;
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

/** "Open repository map…" (FR-045): the map of a repository of the list, chosen from a picker. */
async function openMap(deps: CommandDeps, argument?: unknown): Promise<void> {
  const given = argument as Partial<RepoEntry> | undefined;
  if (given && typeof given.path === 'string' && typeof given.name === 'string') {
    // The list may hold a folder that was moved: compute the key again to find the open map.
    const key = typeof given.key === 'string' && given.key ? given.key : await repoKey(given.path);
    deps.panels.show({ path: given.path, name: given.name, source: given.source ?? 'added', key });
    return;
  }
  const entries = await deps.catalog.list();
  if (entries.length === 0) {
    void vscode.window.showInformationMessage(
      vscode.l10n.t('There are no repositories in the list. Use "Open Folder" first.'),
    );
    return;
  }
  const picked = await vscode.window.showQuickPick(
    entries.map((entry) => ({ label: entry.name, description: entry.path, entry })),
    { placeHolder: vscode.l10n.t('Select a repository'), matchOnDescription: true },
  );
  if (picked) deps.panels.show(picked.entry);
}

/** The folder that a menu of the Explorer or of Source Control passes to its command. */
function folderOf(argument: unknown): vscode.Uri | undefined {
  if (argument instanceof vscode.Uri) return argument;
  const root = (argument as { rootUri?: unknown } | undefined)?.rootUri;
  return root instanceof vscode.Uri ? root : undefined;
}

export function registerCommands(deps: CommandDeps): vscode.Disposable {
  return vscode.Disposable.from(
    vscode.commands.registerCommand('gitmap.openFolder', (argument?: unknown) =>
      openFolder(deps, argument),
    ),
    vscode.commands.registerCommand('gitmap.openMap', (argument?: unknown) =>
      openMap(deps, argument),
    ),
    vscode.commands.registerCommand('gitmap.openMapHere', (argument?: unknown) =>
      openFolder(deps, folderOf(argument)),
    ),
    vscode.commands.registerCommand('gitmap.openMapFromScm', (argument?: unknown) => {
      // Source Control passes the repository it was run on; without it, a picker.
      const folder = folderOf(argument);
      return folder ? openFolder(deps, folder) : openMap(deps);
    }),
    vscode.commands.registerCommand('gitmap.copyHash', async () => {
      const selection = deps.panels.selection();
      if (!selection) {
        void vscode.window.showInformationMessage(
          vscode.l10n.t('Select a commit on the map first.'),
        );
        return;
      }
      await vscode.env.clipboard.writeText(selection.hash);
    }),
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

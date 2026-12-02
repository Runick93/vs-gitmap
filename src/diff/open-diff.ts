// Opens the native diff editor for one file of a commit (FR-027): the version of the parent on
// the left, the version of the commit on the right, in a tab of the group of the map or beside it.
import * as vscode from 'vscode';
import type { ChangedFile } from '../shared/types';
import { BLOB_SCHEME, EMPTY_SIDE, blobPath, blobQuery, diffTitle } from './blob-text';

export interface DiffTarget {
  /** Folder of the repository. */
  repo: string;
  /** Short hash of the commit, for the title. */
  short: string;
  file: ChangedFile;
}

function side(repo: string, path: string, oid: string | null): vscode.Uri {
  return vscode.Uri.from({
    scheme: BLOB_SCHEME,
    path: blobPath(path),
    query: blobQuery(repo, oid ?? EMPTY_SIDE),
  });
}

/** The group where earlier diffs of GitMap are, so that the next ones go to the same place. */
function diffColumn(): vscode.ViewColumn | undefined {
  for (const group of vscode.window.tabGroups.all) {
    const hasDiff = group.tabs.some(
      (tab) =>
        tab.input instanceof vscode.TabInputTextDiff && tab.input.original.scheme === BLOB_SCHEME,
    );
    if (hasDiff) return group.viewColumn;
  }
  return undefined;
}

/** The two sides of the file, with the side that does not exist empty (added or deleted). */
export function diffUris(target: DiffTarget): { left: vscode.Uri; right: vscode.Uri } {
  const { repo, file } = target;
  return {
    left: side(repo, file.oldPath ?? file.path, file.oldOid),
    right: side(repo, file.path, file.newOid),
  };
}

/** Where the diff goes: a tab of the active group (the map's) or the group beside it (RF-51). */
function viewColumn(): vscode.ViewColumn {
  const where = vscode.workspace.getConfiguration('gitmap').get<string>('diffLocation', 'tab');
  return where === 'beside' ? (diffColumn() ?? vscode.ViewColumn.Beside) : vscode.ViewColumn.Active;
}

export async function openDiff(target: DiffTarget): Promise<void> {
  const { left, right } = diffUris(target);
  await vscode.commands.executeCommand(
    'vscode.diff',
    left,
    right,
    diffTitle(target.file, target.short),
    {
      // The map keeps the focus, its zoom, its position and its selection (AC-34).
      viewColumn: viewColumn(),
      preserveFocus: true,
      preview: true,
    } satisfies vscode.TextDocumentShowOptions,
  );
}

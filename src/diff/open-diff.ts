// Opens the native diff editor for one file of a commit (FR-027): the version of the parent on
// the left, the version of the commit on the right, in an editor group beside the map.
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

export async function openDiff(target: DiffTarget): Promise<void> {
  const { left, right } = diffUris(target);
  await vscode.commands.executeCommand(
    'vscode.diff',
    left,
    right,
    diffTitle(target.file, target.short),
    {
      // The map keeps the focus, its zoom, its position and its selection (AC-34).
      viewColumn: diffColumn() ?? vscode.ViewColumn.Beside,
      preserveFocus: true,
      preview: true,
    } satisfies vscode.TextDocumentShowOptions,
  );
}

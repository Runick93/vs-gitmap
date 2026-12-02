// The letters and colours of the files of "Commit changes": A, M, D and R, with the colours of
// the Git decorations of the theme (FR-027).
import * as vscode from 'vscode';
import type { FileStatus } from '../shared/types';

/** Scheme of the resource of each tree item, only used to attach a decoration. */
export const CHANGE_SCHEME = 'gitmap-change';

const COLORS: Record<FileStatus, string> = {
  A: 'gitDecoration.addedResourceForeground',
  M: 'gitDecoration.modifiedResourceForeground',
  D: 'gitDecoration.deletedResourceForeground',
  R: 'gitDecoration.renamedResourceForeground',
};

export function statusLabel(status: FileStatus): string {
  switch (status) {
    case 'A':
      return vscode.l10n.t('Added');
    case 'M':
      return vscode.l10n.t('Modified');
    case 'D':
      return vscode.l10n.t('Deleted');
    case 'R':
      return vscode.l10n.t('Renamed');
  }
}

export function decorationFor(status: FileStatus): vscode.FileDecoration {
  return new vscode.FileDecoration(
    status,
    statusLabel(status),
    new vscode.ThemeColor(COLORS[status]),
  );
}

function isStatus(value: string | null): value is FileStatus {
  return value === 'A' || value === 'M' || value === 'D' || value === 'R';
}

export function registerDecorations(): vscode.Disposable {
  return vscode.window.registerFileDecorationProvider({
    provideFileDecoration(uri) {
      if (uri.scheme !== CHANGE_SCHEME) return undefined;
      const status = new URLSearchParams(uri.query).get('status');
      return isStatus(status) ? decorationFor(status) : undefined;
    },
  });
}

// Texts for the webview: the extension resolves them with `vscode.l10n.t()` and sends them in
// the `init` message, so there is a single source (research R12). Each call must use a string
// literal so that `l10n-dev export` can extract it; the reasons must match
// `REASON_TEXT_KEYS` (checked by tests/unit/l10n.test.ts).
import * as vscode from 'vscode';

/** English text (the key) mapped to its translation in the language of VS Code. */
export function webviewStrings(): Record<string, string> {
  const entries: Array<[string, string]> = [
    ['Loading…', vscode.l10n.t('Loading…')],
    ['Up to date', vscode.l10n.t('Up to date')],
    ['Updating…', vscode.l10n.t('Updating…')],
    ['No Data', vscode.l10n.t('No Data')],
    ['Read-only', vscode.l10n.t('Read-only')],
    ['Open Git settings', vscode.l10n.t('Open Git settings')],
    ['Branch map', vscode.l10n.t('Branch map')],
    [
      'History and relationships between commits',
      vscode.l10n.t('History and relationships between commits'),
    ],
    ['Search hash', vscode.l10n.t('Search hash')],
    ['No results', vscode.l10n.t('No results')],
    ['Commit {0}: {1}', vscode.l10n.t('Commit {0}: {1}')],
    ['Commit {0}: {1}, branch {2}', vscode.l10n.t('Commit {0}: {1}, branch {2}')],
    ['{0} of {1}', vscode.l10n.t('{0} of {1}')],
    ['Refresh', vscode.l10n.t('Refresh')],
    ['Fit view', vscode.l10n.t('Fit view')],
    [
      'Wheel: zoom · Right click + drag: pan · Click: inspect commit',
      vscode.l10n.t('Wheel: zoom · Right click + drag: pan · Click: inspect commit'),
    ],
    ['No selection', vscode.l10n.t('No selection')],
    ['Select a commit on the map', vscode.l10n.t('Select a commit on the map')],
    ['View changes', vscode.l10n.t('View changes')],
    ['{0} local branches', vscode.l10n.t('{0} local branches')],
    ['{0} local branch', vscode.l10n.t('{0} local branch')],
    ['{0} commits', vscode.l10n.t('{0} commits')],
    ['{0} commit', vscode.l10n.t('{0} commit')],
    ['Zoom', vscode.l10n.t('Zoom')],
    ['Zoom out', vscode.l10n.t('Zoom out')],
    ['Zoom in', vscode.l10n.t('Zoom in')],
    ['Reset zoom and center on HEAD', vscode.l10n.t('Reset zoom and center on HEAD')],
    ['merge', vscode.l10n.t('merge')],
    ['merge {0}', vscode.l10n.t('merge {0}')],
    ['revert', vscode.l10n.t('revert')],
    ['Commit', vscode.l10n.t('Commit')],
    ['Merge', vscode.l10n.t('Merge')],
    ['Revert', vscode.l10n.t('Revert')],
    ['Full hash', vscode.l10n.t('Full hash')],
    ['Author', vscode.l10n.t('Author')],
    ['Date', vscode.l10n.t('Date')],
    ['Parent', vscode.l10n.t('Parent')],
    ['Parents', vscode.l10n.t('Parents')],
    ['Branches', vscode.l10n.t('Branches')],
    ['Co-authors', vscode.l10n.t('Co-authors')],
    ['Initial commit', vscode.l10n.t('Initial commit')],
    ['Hash copied', vscode.l10n.t('Hash copied')],
    ['Copy hash', vscode.l10n.t('Copy hash')],
    ['Parent not available on the map', vscode.l10n.t('Parent not available on the map')],
    ['Resize the commit strip', vscode.l10n.t('Resize the commit strip')],
    ['Commit message', vscode.l10n.t('Commit message')],
    [
      'This repository has no commits yet.',
      vscode.l10n.t('This repository has no commits yet.'),
    ],
    [
      'The repository is damaged or cannot be read.',
      vscode.l10n.t('The repository is damaged or cannot be read.'),
    ],
    ['The folder no longer exists.', vscode.l10n.t('The folder no longer exists.')],
    [
      'Git was not found. Set the path of the git executable.',
      vscode.l10n.t('Git was not found. Set the path of the git executable.'),
    ],
    [
      'Git {0} or later is required, but version {1} is installed.',
      vscode.l10n.t('Git {0} or later is required, but version {1} is installed.'),
    ],
    [
      'This repository uses the reftable reference format, which needs Git 2.45 or later.',
      vscode.l10n.t(
        'This repository uses the reftable reference format, which needs Git 2.45 or later.',
      ),
    ],
    [
      'Git considers this folder unsafe (dubious ownership). Mark it as safe in your Git configuration.',
      vscode.l10n.t(
        'Git considers this folder unsafe (dubious ownership). Mark it as safe in your Git configuration.',
      ),
    ],
  ];
  return Object.fromEntries(entries);
}

/** Date and time in the language of VS Code (FR-026). `epochSeconds` is a Git committer time. */
export function formatDateTime(
  epochSeconds: number,
  language: string = vscode.env.language,
): string {
  try {
    return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(epochSeconds * 1000),
    );
  } catch {
    // An unknown language tag: fall back to the default locale of the runtime.
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(epochSeconds * 1000),
    );
  }
}

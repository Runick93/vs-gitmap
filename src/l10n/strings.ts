// Texts for the webview: the extension resolves them with `vscode.l10n.t()` and sends them in
// the `init` message, so there is a single source (research R12). Each call must use a string
// literal so that `l10n-dev export` can extract it.
import * as vscode from 'vscode';

/** English text (the key) mapped to its translation in the language of VS Code. */
export function webviewStrings(): Record<string, string> {
  const entries: Array<[string, string]> = [
    ['Loading…', vscode.l10n.t('Loading…')],
    ['Up to date', vscode.l10n.t('Up to date')],
    ['Updating…', vscode.l10n.t('Updating…')],
    ['No Data', vscode.l10n.t('No Data')],
    ['Read-only', vscode.l10n.t('Read-only')],
  ];
  return Object.fromEntries(entries);
}

/** Date and time in the language of VS Code (FR-026). `epochSeconds` is a Git committer time. */
export function formatDateTime(epochSeconds: number, language: string = vscode.env.language): string {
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

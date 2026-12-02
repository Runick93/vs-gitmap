// Read-only documents of the scheme `gitmap-blob`: each side of a diff is the blob of a commit,
// read with `git cat-file blob` (FR-027, principle I). Nothing is written anywhere.
import * as vscode from 'vscode';
import { readBlob } from '../git/blob';
import { GitError } from '../git/runner';
import { resolveGitPath } from '../map/git-path';
import type { Logger } from '../shared/log';
import { BLOB_SCHEME, EMPTY_SIDE, decodeBlobText, parseBlobQuery } from './blob-text';

export class BlobProvider implements vscode.TextDocumentContentProvider {
  constructor(
    /** Whether `path` is a repository of the list: only those may be read. */
    private readonly isKnownRepo: (path: string) => Promise<boolean>,
    private readonly logger: Logger,
  ) {}

  async provideTextDocumentContent(
    uri: vscode.Uri,
    token: vscode.CancellationToken,
  ): Promise<string> {
    const address = parseBlobQuery(uri.query);
    if (!address) throw new Error(vscode.l10n.t('This version of the file cannot be shown.'));
    if (address.oid === EMPTY_SIDE) return '';
    // A crafted address must not make git read an arbitrary folder.
    if (!(await this.isKnownRepo(address.repo))) {
      throw new Error(vscode.l10n.t('This version of the file cannot be shown.'));
    }
    const controller = new AbortController();
    const subscription = token.onCancellationRequested(() => controller.abort());
    try {
      const bytes = await readBlob(address.oid, {
        cwd: address.repo,
        gitPath: resolveGitPath(),
        signal: controller.signal,
      });
      return decodeBlobText(bytes);
    } catch (error) {
      const kind = error instanceof GitError ? error.kind : 'unexpected';
      this.logger.warn(`diff: could not read a version of a file (${kind})`);
      // The message shows no path nor the output of git; the cause stays in the object only.
      throw new Error(vscode.l10n.t('Could not read this version of the file.'), { cause: error });
    } finally {
      subscription.dispose();
    }
  }
}

export function registerBlobProvider(
  isKnownRepo: (path: string) => Promise<boolean>,
  logger: Logger,
): vscode.Disposable {
  return vscode.workspace.registerTextDocumentContentProvider(
    BLOB_SCHEME,
    new BlobProvider(isKnownRepo, logger),
  );
}

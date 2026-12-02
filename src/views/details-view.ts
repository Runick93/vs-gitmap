// The "Commit details" tab of the bottom panel (RF-47): the strip of the commit selected in the
// map that was active last, so that the editor keeps all its height. The map tells this view what
// is selected; "View changes" and "copy hash" go back to the map that owns the commit.
import * as vscode from 'vscode';
import { webviewStrings } from '../l10n/strings';
import { buildWebviewHtml, createNonce } from '../map/html';
import {
  parseWebviewMessage,
  type ExtensionMessage,
  type WebviewMessage,
} from '../shared/protocol';
import type { CommitDetail, RepoEntry, StripCommit } from '../shared/types';

export const DETAILS_VIEW_ID = 'gitmap.details';

/** What the maps tell the view. */
export interface DetailsController {
  /** The commit selected in the map of `entry` (null: the selection was cleared). */
  show(entry: RepoEntry, commit: StripCommit | null): void;
  /** What was read of a commit, or why it could not be read. */
  detail(entry: RepoEntry, hash: string, detail: CommitDetail | undefined, error?: string): void;
  /** The map of `entry` was closed. */
  forget(entry: RepoEntry): void;
}

/** What the view asks of the map that owns the commit. */
export type DetailsAction = Extract<WebviewMessage, { type: 'openChanges' | 'copyHash' }>;

type DetailMessage = Extract<ExtensionMessage, { type: 'commitDetail' }>;

class DetailsView implements DetailsController, vscode.WebviewViewProvider, vscode.Disposable {
  private view: vscode.WebviewView | null = null;
  private current: { entry: RepoEntry; commit: StripCommit } | null = null;
  private answer: DetailMessage | null = null;
  /** The tab shows itself the first time a commit is selected, and not again (RF-47). */
  private revealed = false;
  private readonly registration: vscode.Disposable;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly act: (entry: RepoEntry, action: DetailsAction) => void,
  ) {
    this.registration = vscode.window.registerWebviewViewProvider(DETAILS_VIEW_ID, this);
  }

  // --- what the maps tell the view -------------------------------------------------------------

  show(entry: RepoEntry, commit: StripCommit | null): void {
    if (commit === null) {
      // Only the map that owns the shown commit clears it.
      if (this.current?.entry.key !== entry.key) return;
      this.current = null;
      this.answer = null;
      this.post({ type: 'detailsShow', commit: null });
      return;
    }
    if (this.current?.entry.key !== entry.key || this.current.commit.hash !== commit.hash) {
      this.answer = null;
    }
    this.current = { entry, commit };
    this.post({ type: 'detailsShow', commit });
    if (!this.revealed) {
      this.revealed = true;
      // Without taking the focus away from the map.
      this.view?.show(true);
      if (!this.view) void vscode.commands.executeCommand(`${DETAILS_VIEW_ID}.focus`);
    }
  }

  detail(entry: RepoEntry, hash: string, detail: CommitDetail | undefined, error?: string): void {
    if (this.current?.entry.key !== entry.key || this.current.commit.hash !== hash) return;
    this.answer =
      detail !== undefined
        ? { type: 'commitDetail', hash, detail }
        : { type: 'commitDetail', hash, error: error ?? '' };
    this.post(this.answer);
  }

  forget(entry: RepoEntry): void {
    if (this.current?.entry.key !== entry.key) return;
    this.current = null;
    this.answer = null;
    this.post({ type: 'detailsShow', commit: null });
  }

  /** What the tab shows, for the tests. */
  snapshot(): { hash: string | null; title: string | null; detailed: boolean } {
    return {
      hash: this.current?.commit.hash ?? null,
      title: this.current?.commit.title ?? null,
      detailed: this.answer?.detail !== undefined,
    };
  }

  // --- the webview -----------------------------------------------------------------------------

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    const root = vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview');
    const { webview } = view;
    webview.options = { enableScripts: true, localResourceRoots: [root] };
    webview.html = buildWebviewHtml({
      cspSource: webview.cspSource,
      nonce: createNonce(),
      scriptUri: webview.asWebviewUri(vscode.Uri.joinPath(root, 'details.js')).toString(),
      styleUri: webview.asWebviewUri(vscode.Uri.joinPath(root, 'styles.css')).toString(),
      title: vscode.l10n.t('Commit details'),
      lang: vscode.env.language,
    });
    view.onDidDispose(() => {
      if (this.view === view) this.view = null;
    });
    webview.onDidReceiveMessage((raw: unknown) => {
      const message = parseWebviewMessage(raw);
      if (!message) return;
      if (message.type === 'ready') {
        // A webview that is built again (the tab was hidden) gets everything back.
        this.post({ type: 'detailsInit', l10n: webviewStrings() });
        if (this.current) this.post({ type: 'detailsShow', commit: this.current.commit });
        if (this.answer) this.post(this.answer);
      } else if (
        (message.type === 'openChanges' || message.type === 'copyHash') &&
        this.current &&
        message.hash === this.current.commit.hash
      ) {
        this.act(this.current.entry, message);
      }
    });
  }

  dispose(): void {
    this.registration.dispose();
  }

  private post(message: ExtensionMessage): void {
    void this.view?.webview.postMessage(message);
  }
}

export interface DetailsViewHandle extends vscode.Disposable {
  readonly controller: DetailsController;
  snapshot(): { hash: string | null; title: string | null; detailed: boolean };
}

export function registerDetailsView(
  extensionUri: vscode.Uri,
  act: (entry: RepoEntry, action: DetailsAction) => void,
): DetailsViewHandle {
  const view = new DetailsView(extensionUri, act);
  return { controller: view, snapshot: () => view.snapshot(), dispose: () => view.dispose() };
}

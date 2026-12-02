// The "Commit changes" view (FR-025 to FR-030): the text files of the commit selected in the map
// that was active last, with the parent selector for merges. Clicking a file opens the native diff.
import * as vscode from 'vscode';
import { openDiff } from '../diff/open-diff';
import { readCommitChanges, type CommitChanges } from '../git/changes';
import { GitError } from '../git/runner';
import { resolveGitPath } from '../map/git-path';
import type { Logger } from '../shared/log';
import type { ChangedFile, ChangesSnapshot, RepoEntry } from '../shared/types';
import { CHANGE_SCHEME, statusLabel } from './decorations';

export const CHANGES_VIEW_ID = 'gitmap.commitChanges';
export const OPEN_CHANGED_FILE_COMMAND = 'gitmap.openChangedFile';
const ACTIVE_CONTEXT = 'gitmap.changes.active';
const MULTI_PARENT_CONTEXT = 'gitmap.changes.multiParent';

/** What the maps tell the view, and ask of it. */
export interface ChangesController {
  /** A commit was selected in the map of `entry` (null: the selection was cleared). */
  select(entry: RepoEntry, hash: string | null): void;
  /** The selected commit is no longer on the map after an update. */
  gone(entry: RepoEntry, hash: string): void;
  /** Shows the changes of `hash` and opens the diff of its first file. */
  open(entry: RepoEntry, hash: string): Promise<void>;
}

class ChangesView
  implements ChangesController, vscode.TreeDataProvider<ChangedFile>, vscode.Disposable
{
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private readonly view: vscode.TreeView<ChangedFile>;

  private current: { entry: RepoEntry; hash: string } | null = null;
  private status: ChangesSnapshot['status'] = 'empty';
  private result: CommitChanges | null = null;
  private failure: string | null = null;
  /** The file whose diff was opened last, so that a change of parent can reopen it. */
  private lastOpened: string | null = null;
  private loading: AbortController | null = null;
  private pending: Promise<void> = Promise.resolve();
  private generation = 0;

  constructor(private readonly logger: Logger) {
    this.view = vscode.window.createTreeView(CHANGES_VIEW_ID, { treeDataProvider: this });
    void this.setContexts();
  }

  // --- what the maps tell the view -------------------------------------------------------------

  select(entry: RepoEntry, hash: string | null): void {
    if (hash === null) {
      // Only the map that owns the shown commit clears it; the notice of a vanished commit stays.
      if (this.current?.entry.key !== entry.key || this.status === 'gone') return;
      this.clear();
      return;
    }
    // The same commit again (a second click) keeps what was opened; another one starts over.
    if (this.current?.entry.key !== entry.key || this.current.hash !== hash) this.lastOpened = null;
    this.pending = this.load(entry, hash, 0);
  }

  gone(entry: RepoEntry, hash: string): void {
    if (this.current?.entry.key !== entry.key || this.current.hash !== hash) return;
    this.loading?.abort();
    this.generation++;
    this.status = 'gone';
    this.result = null;
    this.render();
  }

  async open(entry: RepoEntry, hash: string): Promise<void> {
    if (this.current?.entry.key !== entry.key || this.current.hash !== hash) {
      this.select(entry, hash);
    }
    await this.pending;
    const files = this.result?.files ?? [];
    const first = files[0];
    if (first) {
      this.lastOpened = null;
      await this.reveal(first);
      await this.openFile(first.path);
    } else {
      await this.reveal(undefined);
    }
  }

  // --- the view --------------------------------------------------------------------------------

  getChildren(): ChangedFile[] {
    return this.status === 'ready' ? (this.result?.files ?? []) : [];
  }

  getParent(): undefined {
    return undefined;
  }

  getTreeItem(file: ChangedFile): vscode.TreeItem {
    const slash = file.path.lastIndexOf('/');
    const item = new vscode.TreeItem(
      file.path.slice(slash + 1),
      vscode.TreeItemCollapsibleState.None,
    );
    item.id = file.path;
    item.description = slash > 0 ? file.path.slice(0, slash) : '';
    item.resourceUri = vscode.Uri.from({
      scheme: CHANGE_SCHEME,
      path: `/${file.path}`,
      query: new URLSearchParams({ status: file.status }).toString(),
    });
    item.tooltip =
      file.oldPath === null
        ? `${file.path} — ${statusLabel(file.status)}`
        : `${file.oldPath} → ${file.path} — ${statusLabel(file.status)}`;
    item.command = {
      command: OPEN_CHANGED_FILE_COMMAND,
      title: item.label as string,
      arguments: [file.path],
    };
    return item;
  }

  /** What the view shows, for the tests (it waits for a load in progress). */
  async snapshot(): Promise<ChangesSnapshot> {
    await this.pending;
    const result = this.result;
    return {
      status: this.status,
      hash: this.current?.hash ?? null,
      description: this.description(),
      message: this.message(),
      parentIndex: result?.parentIndex ?? -1,
      parents: (result?.parents ?? []).map(({ short, subject }) => ({ short, subject })),
      files: (result?.files ?? []).map(({ path, oldPath, status }) => ({ path, oldPath, status })),
    };
  }

  // --- opening files and picking a parent ------------------------------------------------------

  /** Opens the diff of a file of the list; anything that is not on the list is ignored. */
  async openFile(path: string): Promise<void> {
    await this.pending;
    const file = this.result?.files.find((candidate) => candidate.path === path);
    if (!this.current || !file) return;
    this.lastOpened = file.path;
    await openDiff({
      repo: this.current.entry.path,
      short: this.current.hash.slice(0, 7),
      file,
    });
  }

  /** The selector of the parent of a merge (FR-029). */
  async pickParent(index?: number): Promise<void> {
    await this.pending;
    const result = this.result;
    const current = this.current;
    if (!result || !current || result.parents.length < 2) return;
    let chosen = index;
    if (chosen === undefined) {
      const picked = await vscode.window.showQuickPick(
        result.parents.map((parent, i) => ({
          label: parent.short,
          description: parent.subject,
          detail: i === result.parentIndex ? vscode.l10n.t('Current') : undefined,
          index: i,
        })),
        { title: vscode.l10n.t('Compare with the parent…'), matchOnDescription: true },
      );
      chosen = picked?.index;
    }
    if (chosen === undefined || chosen === result.parentIndex) return;
    const reopen = this.lastOpened;
    this.pending = this.load(current.entry, current.hash, chosen);
    await this.pending;
    // The diff follows the new parent: the same file if it is still there, else the first one.
    if (reopen !== null) {
      const files = this.result?.files ?? [];
      const target = files.find((file) => file.path === reopen) ?? files[0];
      if (target) await this.openFile(target.path);
    }
  }

  dispose(): void {
    this.loading?.abort();
    this.view.dispose();
    this.changed.dispose();
  }

  // --- internals -------------------------------------------------------------------------------

  private load(entry: RepoEntry, hash: string, parentIndex: number): Promise<void> {
    this.loading?.abort();
    const controller = new AbortController();
    this.loading = controller;
    const generation = ++this.generation;
    this.current = { entry, hash };
    this.status = 'loading';
    this.failure = null;
    this.render();
    return readCommitChanges(hash, {
      cwd: entry.path,
      gitPath: resolveGitPath(),
      signal: controller.signal,
      parentIndex,
    }).then(
      (result) => {
        if (generation !== this.generation) return;
        this.result = result;
        this.status = 'ready';
        this.render();
      },
      (error: unknown) => {
        if (generation !== this.generation) return;
        const kind = error instanceof GitError ? error.kind : 'unexpected';
        this.logger.warn(`changes: could not read the changes of a commit (${kind})`);
        this.result = null;
        this.status = 'error';
        this.failure = vscode.l10n.t('Could not read the changes of this commit.');
        this.render();
      },
    );
  }

  private clear(): void {
    this.loading?.abort();
    this.generation++;
    this.current = null;
    this.result = null;
    this.status = 'empty';
    this.lastOpened = null;
    this.render();
  }

  private description(): string {
    const { current, result } = this;
    if (!current) return '';
    const short = current.hash.slice(0, 7);
    const title = result && result.subject !== '' ? `${result.subject} (${short})` : short;
    if (result && result.parents.length > 1 && result.parentIndex >= 0) {
      const parent = result.parents[result.parentIndex];
      if (parent) return `${title} · ${vscode.l10n.t('vs {0}', parent.short)}`;
    }
    return title;
  }

  private message(): string | null {
    switch (this.status) {
      case 'gone':
        return vscode.l10n.t('The commit is no longer on the map.');
      case 'error':
        return this.failure;
      case 'ready': {
        const parts: string[] = [];
        if (this.result && this.result.parentIndex < 0) parts.push(vscode.l10n.t('Initial commit'));
        if (this.result && this.result.files.length === 0) {
          parts.push(vscode.l10n.t('No text changes to show.'));
        }
        return parts.length > 0 ? parts.join(' ') : null;
      }
      default:
        return null;
    }
  }

  private render(): void {
    this.view.description = this.description() || undefined;
    this.view.message = this.message() ?? undefined;
    this.changed.fire();
    void this.setContexts();
  }

  private async setContexts(): Promise<void> {
    await vscode.commands.executeCommand('setContext', ACTIVE_CONTEXT, this.current !== null);
    await vscode.commands.executeCommand(
      'setContext',
      MULTI_PARENT_CONTEXT,
      (this.result?.parents.length ?? 0) > 1,
    );
  }

  /** Shows the view without taking the focus away from the map. */
  private async reveal(file: ChangedFile | undefined): Promise<void> {
    try {
      if (file) await this.view.reveal(file, { select: true, focus: false });
      else await vscode.commands.executeCommand(`${CHANGES_VIEW_ID}.focus`);
    } catch {
      // The view may not be able to show the element yet; the diff opens anyway.
    }
  }
}

export interface ChangesViewHandle extends vscode.Disposable {
  readonly controller: ChangesController;
  snapshot(): Promise<ChangesSnapshot>;
  openFile(path: string): Promise<void>;
  pickParent(index?: number): Promise<void>;
}

export function registerChangesView(logger: Logger): ChangesViewHandle {
  const view = new ChangesView(logger);
  return {
    controller: view,
    snapshot: () => view.snapshot(),
    openFile: (path) => view.openFile(path),
    pickParent: (index) => view.pickParent(index),
    dispose: () => view.dispose(),
  };
}

// The repositories the user can open (FR-007): the ones of the workspace and of the built-in Git
// extension, found by themselves, and the ones added with "Open Folder" (kept by the store).
import * as vscode from 'vscode';
import type { RepoEntry } from '../shared/types';
import { discoverRepos, mergeRepos } from './discovery';
import { repoKey } from './path-key';
import type { RepoStore } from './repo-store';
import { validateRepoFolder } from './validate';

/** The part of the API of the built-in Git extension that is used (`vscode.git`, version 1). */
interface GitApi {
  repositories: ReadonlyArray<{ rootUri: vscode.Uri }>;
  onDidOpenRepository: vscode.Event<unknown>;
  onDidCloseRepository: vscode.Event<unknown>;
}

export class RepoCatalog implements vscode.Disposable {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changed.event;
  private readonly subscriptions: vscode.Disposable[] = [];
  private gitApi: GitApi | undefined;
  private gitSubscriptions: vscode.Disposable[] = [];
  /** The paths of the last list, so that the reading of a file does not rebuild the list each time. */
  private knownPaths: Promise<Set<string>> | null = null;

  constructor(private readonly store: RepoStore) {
    const storeSubscription = store.onDidChange(() => this.changed.fire());
    this.subscriptions.push(this.onDidChange(() => (this.knownPaths = null)));
    this.subscriptions.push(
      { dispose: () => storeSubscription.dispose() },
      vscode.workspace.onDidChangeWorkspaceFolders(() => this.changed.fire()),
      // The Git extension may become active after this one.
      vscode.extensions.onDidChange(() => {
        this.attachGit();
        this.changed.fire();
      }),
      this.changed,
    );
    this.attachGit();
  }

  /** Listens to the Git extension, only if it is already active: GitMap never activates it. */
  private attachGit(): void {
    if (this.gitApi) return;
    const extension = vscode.extensions.getExtension<{ getAPI(version: 1): GitApi }>('vscode.git');
    if (!extension?.isActive) return;
    try {
      const api = extension.exports.getAPI(1);
      this.gitApi = api;
      this.gitSubscriptions = [
        api.onDidOpenRepository(() => this.changed.fire()),
        api.onDidCloseRepository(() => this.changed.fire()),
      ].map((subscription) => subscription as vscode.Disposable);
    } catch {
      // Its API is optional: without it only the folders of the workspace are listed.
      this.gitApi = undefined;
    }
  }

  /** Workspace and Git repositories first, then the added ones; each repository once. */
  async list(): Promise<RepoEntry[]> {
    const workspaceFolders = (vscode.workspace.workspaceFolders ?? [])
      .filter((folder) => folder.uri.scheme === 'file')
      .map((folder) => folder.uri.fsPath);
    const gitRepositories = (this.gitApi?.repositories ?? [])
      .filter((repository) => repository.rootUri.scheme === 'file')
      .map((repository) => repository.rootUri.fsPath);
    const discovered = await discoverRepos(
      { workspaceFolders, gitRepositories },
      { validate: async (path) => (await validateRepoFolder(path)).ok, keyOf: repoKey },
    );
    return mergeRepos(discovered, await this.store.list());
  }

  /**
   * Whether `path` is the folder of a repository of the list. Answers from the last list, which is
   * rebuilt only when the list changes (every file of a diff asks), and looks again once before
   * saying no.
   */
  async knows(path: string): Promise<boolean> {
    this.knownPaths ??= this.list().then((entries) => new Set(entries.map((entry) => entry.path)));
    if ((await this.knownPaths).has(path)) return true;
    this.knownPaths = this.list().then((entries) => new Set(entries.map((entry) => entry.path)));
    return (await this.knownPaths).has(path);
  }

  dispose(): void {
    for (const subscription of [...this.subscriptions, ...this.gitSubscriptions]) {
      subscription.dispose();
    }
  }
}

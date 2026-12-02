// The "Repositories" view (FR-002, FR-007): the list of repositories, with the count in the badge.
import * as vscode from 'vscode';
import type { RepoEntry } from '../shared/types';

export const REPOSITORIES_VIEW_ID = 'gitmap.repositories';
/** Internal command: opens the map of a list entry (not contributed to the palette). */
export const OPEN_ENTRY_COMMAND = 'gitmap.openEntry';

/** The list the view shows: the repositories of the workspace and the added ones (FR-007). */
export interface RepoList {
  list(): Promise<RepoEntry[]>;
  onDidChange(listener: () => void): { dispose(): void };
}

class RepositoriesProvider implements vscode.TreeDataProvider<RepoEntry> {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;

  constructor(private readonly repos: RepoList) {}

  refresh(): void {
    this.changed.fire();
  }

  getChildren(): Promise<RepoEntry[]> {
    return this.repos.list();
  }

  getTreeItem(entry: RepoEntry): vscode.TreeItem {
    const item = new vscode.TreeItem(entry.name, vscode.TreeItemCollapsibleState.None);
    item.id = entry.key;
    item.tooltip = entry.path;
    item.iconPath = new vscode.ThemeIcon('repo');
    item.contextValue = entry.source === 'added' ? 'gitmap.repo.added' : 'gitmap.repo.workspace';
    item.command = { command: OPEN_ENTRY_COMMAND, title: entry.name, arguments: [entry] };
    return item;
  }

  dispose(): void {
    this.changed.dispose();
  }
}

export interface RepositoriesViewHandle extends vscode.Disposable {
  /** What each row shows, for the tests: its name, its tooltip (the full path) and its kind. */
  items(): Promise<Array<{ label: string; tooltip: string; contextValue: string }>>;
}

export function registerRepositoriesView(repos: RepoList): RepositoriesViewHandle {
  const provider = new RepositoriesProvider(repos);
  const view = vscode.window.createTreeView(REPOSITORIES_VIEW_ID, {
    treeDataProvider: provider,
    showCollapseAll: false,
  });

  const update = async (): Promise<void> => {
    const count = (await repos.list()).length;
    view.badge =
      count > 0 ? { value: count, tooltip: vscode.l10n.t('Repositories: {0}', count) } : undefined;
    provider.refresh();
  };
  const subscription = repos.onDidChange(() => void update());
  void update();

  return {
    items: async () =>
      (await provider.getChildren()).map((entry) => {
        const item = provider.getTreeItem(entry);
        return {
          label: String(item.label),
          tooltip: String(item.tooltip),
          contextValue: item.contextValue ?? '',
        };
      }),
    dispose: () =>
      vscode.Disposable.from(view, provider, { dispose: () => subscription.dispose() }).dispose(),
  };
}

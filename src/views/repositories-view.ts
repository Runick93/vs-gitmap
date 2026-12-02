// The "Repositories" view (FR-002, FR-007): the list of repositories, with the count in the badge.
import * as vscode from 'vscode';
import type { RepoStore } from '../repos/repo-store';
import type { RepoEntry } from '../shared/types';

export const REPOSITORIES_VIEW_ID = 'gitmap.repositories';
/** Internal command: opens the map of a list entry (not contributed to the palette). */
export const OPEN_ENTRY_COMMAND = 'gitmap.openEntry';

class RepositoriesProvider implements vscode.TreeDataProvider<RepoEntry> {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;

  constructor(private readonly store: RepoStore) {}

  refresh(): void {
    this.changed.fire();
  }

  getChildren(): Promise<RepoEntry[]> {
    return this.store.list();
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

export function registerRepositoriesView(store: RepoStore): vscode.Disposable {
  const provider = new RepositoriesProvider(store);
  const view = vscode.window.createTreeView(REPOSITORIES_VIEW_ID, {
    treeDataProvider: provider,
    showCollapseAll: false,
  });

  const update = async (): Promise<void> => {
    const count = (await store.list()).length;
    view.badge =
      count > 0 ? { value: count, tooltip: vscode.l10n.t('Repositories: {0}', count) } : undefined;
    provider.refresh();
  };
  const subscription = store.onDidChange(() => void update());
  void update();

  return vscode.Disposable.from(view, provider, { dispose: () => subscription.dispose() });
}

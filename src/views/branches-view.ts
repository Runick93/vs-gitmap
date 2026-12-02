// The "Branches" view (RF-34, RF-40): the local branches of the map that was active last, each
// with its colour, its name and an eye that hides it from the map or shows it again. The map is
// the source of truth: it tells the view what it has, and the view asks it to hide or show.
import * as vscode from 'vscode';
import type { RepoEntry } from '../shared/types';
import { branchIcon, branchRows, type BranchRow, type BranchesInput } from './branches-model';

export const BRANCHES_VIEW_ID = 'gitmap.branches';
export const TOGGLE_BRANCH_COMMAND = 'gitmap.toggleBranch';
export const GO_TO_BRANCH_COMMAND = 'gitmap.goToBranch';

/** What the maps tell the view. */
export interface BranchesController {
  /** The branches of the map of `entry` changed (the map was drawn, or a branch was hidden). */
  set(entry: RepoEntry, input: BranchesInput): void;
  /** The map of `entry` is the one in use now. */
  activate(entry: RepoEntry): void;
  /** The map of `entry` was closed. */
  forget(entry: RepoEntry): void;
}

class BranchesView
  implements BranchesController, vscode.TreeDataProvider<BranchRow>, vscode.Disposable
{
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private readonly view: vscode.TreeView<BranchRow>;
  private readonly inputs = new Map<string, BranchesInput>();
  private currentKey: string | null = null;

  constructor(
    private readonly toggle: (key: string, name: string) => void,
    private readonly goTo: (key: string, name: string) => void,
  ) {
    this.view = vscode.window.createTreeView(BRANCHES_VIEW_ID, { treeDataProvider: this });
    this.render();
  }

  set(entry: RepoEntry, input: BranchesInput): void {
    this.inputs.set(entry.key, input);
    if (this.currentKey === null) this.currentKey = entry.key;
    if (this.currentKey === entry.key) this.render();
  }

  activate(entry: RepoEntry): void {
    if (this.currentKey === entry.key) return;
    this.currentKey = entry.key;
    this.render();
  }

  forget(entry: RepoEntry): void {
    this.inputs.delete(entry.key);
    if (this.currentKey !== entry.key) return;
    this.currentKey = [...this.inputs.keys()].at(-1) ?? null;
    this.render();
  }

  /** Hides or shows a branch of the map in use. */
  toggleBranch(name: string): void {
    if (this.currentKey !== null) this.toggle(this.currentKey, name);
  }

  /** Takes the map in use to where a branch was born (RF-50). */
  goToBranch(name: string): void {
    if (this.currentKey !== null) this.goTo(this.currentKey, name);
  }

  /** The branches that are listed, for the tests. */
  items(): { name: string; hidden: boolean }[] {
    return this.rows().flatMap((row) =>
      row.kind === 'branch' ? [{ name: row.name, hidden: row.hidden }] : [],
    );
  }

  // --- the view --------------------------------------------------------------------------------

  getChildren(): BranchRow[] {
    return this.rows();
  }

  getParent(): undefined {
    return undefined;
  }

  getTreeItem(row: BranchRow): vscode.TreeItem {
    if (row.kind === 'merge') {
      const item = new vscode.TreeItem(
        vscode.l10n.t('merge'),
        vscode.TreeItemCollapsibleState.None,
      );
      item.id = 'merge';
      item.iconPath = vscode.Uri.parse(branchIcon(row.color, false, 'dash'));
      item.contextValue = 'merge';
      return item;
    }
    const item = new vscode.TreeItem(row.name, vscode.TreeItemCollapsibleState.None);
    item.id = `branch:${row.name}`;
    item.iconPath = vscode.Uri.parse(branchIcon(row.color, row.hidden));
    item.description = row.hidden ? vscode.l10n.t('Hidden') : undefined;
    item.tooltip = row.name;
    item.contextValue = row.hidden ? 'branch.hidden' : 'branch.shown';
    // A click on the row goes to the origin of the branch; only the eye hides or shows it (RF-50).
    item.command = {
      command: GO_TO_BRANCH_COMMAND,
      title: vscode.l10n.t('Go to the origin of the branch'),
      arguments: [row.name],
    };
    return item;
  }

  dispose(): void {
    this.view.dispose();
    this.changed.dispose();
  }

  // --- internals -------------------------------------------------------------------------------

  private rows(): BranchRow[] {
    return branchRows(this.currentKey === null ? null : (this.inputs.get(this.currentKey) ?? null));
  }

  private render(): void {
    const empty = this.rows().length === 0;
    this.view.message = empty ? vscode.l10n.t('Open a map to see its branches.') : undefined;
    this.changed.fire();
  }
}

export interface BranchesViewHandle extends vscode.Disposable {
  readonly controller: BranchesController;
  items(): { name: string; hidden: boolean }[];
}

/** The view and its commands. `toggle` asks the map of a repository to hide or show a branch. */
export function registerBranchesView(
  toggle: (key: string, name: string) => void,
  goTo: (key: string, name: string) => void,
): BranchesViewHandle {
  const view = new BranchesView(toggle, goTo);
  const nameOf = (argument: unknown): string | null => {
    const name =
      typeof argument === 'string' ? argument : (argument as { name?: unknown } | undefined)?.name;
    return typeof name === 'string' && name !== '' ? name : null;
  };
  // The eye and "show" are the same action: the state of the branch says which it is.
  const run = (argument: unknown): void => {
    const name = nameOf(argument);
    if (name !== null) view.toggleBranch(name);
  };
  const goToOrigin = (argument: unknown): void => {
    const name = nameOf(argument);
    if (name !== null) view.goToBranch(name);
  };
  const commands = [
    ...[TOGGLE_BRANCH_COMMAND, 'gitmap.hideBranch', 'gitmap.showBranch'].map((id) =>
      vscode.commands.registerCommand(id, run),
    ),
    vscode.commands.registerCommand(GO_TO_BRANCH_COMMAND, goToOrigin),
  ];
  return {
    controller: view,
    items: () => view.items(),
    dispose: () => {
      for (const command of commands) command.dispose();
      view.dispose();
    },
  };
}

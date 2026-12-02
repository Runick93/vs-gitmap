// Entry point of the extension (extension host). Wires the modules together; features are
// registered here by their own phases (see specs/001-gitmap-branch-map/tasks.md).
import * as vscode from 'vscode';
import { registerCommands } from './commands';
import { GraphClient } from './map/commit-service';
import { MapPanels, MAP_VIEW_TYPE, STRIP_HEIGHT_KEY } from './map/map-panel';
import { registerMapSerializer, restoreMap } from './map/map-serializer';
import { RepoCatalog } from './repos/catalog';
import { RepoStore } from './repos/repo-store';
import { createLogger, type Logger } from './shared/log';
import type { GitMapTestApi, TestMessageEvent } from './shared/types';
import { registerBlobProvider } from './diff/blob-provider';
import { registerDecorations } from './views/decorations';
import { registerBranchesView } from './views/branches-view';
import { registerChangesView } from './views/changes-view';
import { registerDetailsView } from './views/details-view';
import { registerRepositoriesView } from './views/repositories-view';

/** Everything the modules share. */
export interface Services {
  context: vscode.ExtensionContext;
  logger: Logger;
  store: RepoStore;
  panels: MapPanels;
  /** Emits the map messages of both directions; only exposed to the test harness. */
  testEvents: vscode.EventEmitter<TestMessageEvent>;
}

export function activate(context: vscode.ExtensionContext): GitMapTestApi | undefined {
  const channel = vscode.window.createOutputChannel('GitMap');
  const testEvents = new vscode.EventEmitter<TestMessageEvent>();
  context.subscriptions.push(channel, testEvents);

  // The output channel never shows paths outside the folders of the open repositories.
  const logger = createLogger(
    (line) => channel.appendLine(line),
    () => (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath),
  );
  logger.info('GitMap activated');

  // `globalState` is kept per environment: the local machine and each remote have their own list.
  const store = new RepoStore(context.globalState);
  const catalog = new RepoCatalog(store);
  const graph = new GraphClient(
    vscode.Uri.joinPath(context.extensionUri, 'dist', 'worker.js').fsPath,
  );
  const changes = registerChangesView(logger);
  // The view asks the maps to hide a branch, and the maps are created after it.
  let hideBranch: (key: string, name: string) => void = () => undefined;
  let goToBranch: (key: string, name: string) => void = () => undefined;
  const branches = registerBranchesView(
    (key, name) => hideBranch(key, name),
    (key, name) => goToBranch(key, name),
  );
  // "View changes" and "copy hash" of the panel go back to the map that owns the commit.
  let actOnMap: (key: string, message: unknown) => void = () => undefined;
  const details = registerDetailsView(context.extensionUri, (entry, action) =>
    actOnMap(entry.key, action),
  );
  const panels = new MapPanels({
    context,
    logger,
    graph,
    changes: changes.controller,
    branches: branches.controller,
    details: details.controller,
    emit: (event) => testEvents.fire(event),
  });
  hideBranch = (key, name) => panels.toggleBranch(key, name);
  goToBranch = (key, name) => panels.goToBranch(key, name);
  actOnMap = (key, message) => void panels.deliver(key, message);
  const services: Services = { context, logger, store, panels, testEvents };

  const repositoriesView = registerRepositoriesView(catalog);
  context.subscriptions.push(
    panels,
    catalog,
    changes,
    branches,
    details,
    registerDecorations(),
    registerBlobProvider((path) => catalog.knows(path), logger),
    registerMapSerializer(panels, catalog, logger),
    { dispose: () => graph.dispose() },
    repositoriesView,
    registerCommands({
      store: services.store,
      catalog,
      panels: services.panels,
      changes,
      logger,
    }),
  );

  // Only the integration tests get an API (`ExtensionMode.Test`); real users get none.
  if (context.extensionMode === vscode.ExtensionMode.Test) {
    return {
      onMessage: (listener) => testEvents.event(listener),
      getRepositories: () => catalog.list(),
      getRepositoryItems: () => repositoriesView.items(),
      getOpenMaps: () => panels.keys(),
      restoreMap: async (state) => {
        // What VS Code does for each tab it brings back after a restart.
        const panel = vscode.window.createWebviewPanel(
          MAP_VIEW_TYPE,
          'GitMap',
          vscode.ViewColumn.Active,
          { enableScripts: true },
        );
        await restoreMap(panels, catalog, panel, state, logger);
      },
      resetState: async () => {
        panels.closeAll();
        await store.clear();
        await context.globalState.update(STRIP_HEIGHT_KEY, undefined);
      },
      postFromWebview: (repoKey, message) => panels.deliver(repoKey, message),
      getBranches: () => branches.items(),
      getDetails: () => details.snapshot(),
      getChanges: () => changes.snapshot(),
      openChangedFile: (path) => changes.openFile(path),
      pickParentIndex: (index) => changes.pickParent(index),
    };
  }
  return undefined;
}

export function deactivate(): void {
  // Disposables are released through `context.subscriptions`.
}

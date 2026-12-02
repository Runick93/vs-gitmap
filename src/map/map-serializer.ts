// Restores the maps that were open when VS Code closed (FR-011): the same tabs, groups and
// active tab, with the zoom, the pan and the selection of each one. A folder that no longer exists
// shows "No Data" in its map without stopping the others from loading.
import { basename } from 'node:path';
import * as vscode from 'vscode';
import { repoKey } from '../repos/path-key';
import type { RepoCatalog } from '../repos/catalog';
import { validateViewState } from '../shared/protocol';
import type { Logger } from '../shared/log';
import type { RepoEntry } from '../shared/types';
import { MAP_VIEW_TYPE, type MapPanels } from './map-panel';

/** Binds a panel that VS Code gives back to the map of its repository. */
export async function restoreMap(
  panels: MapPanels,
  catalog: RepoCatalog,
  panel: vscode.WebviewPanel,
  state: unknown,
  logger: Logger,
): Promise<void> {
  const saved = validateViewState(state);
  // The state of the webview names the folder of the repository as it was shown.
  if (!saved) {
    logger.warn('A saved map had no usable state: its tab was closed');
    panel.dispose();
    return;
  }
  const key = await repoKey(saved.repoKey);
  const known = (await catalog.list()).find((entry) => entry.key === key);
  const entry: RepoEntry = known ?? {
    path: saved.repoKey,
    key,
    name: basename(saved.repoKey) || saved.repoKey,
    source: 'added',
  };
  // One map per repository: a second tab of the same one is not restored.
  // Hidden branches last as long as the session: a map that comes back shows all of them (RF-40).
  if (!panels.restore(entry, panel, { ...saved, hiddenBranches: [] })) panel.dispose();
}

export function registerMapSerializer(
  panels: MapPanels,
  catalog: RepoCatalog,
  logger: Logger,
): vscode.Disposable {
  return vscode.window.registerWebviewPanelSerializer(MAP_VIEW_TYPE, {
    deserializeWebviewPanel: (panel, state) => restoreMap(panels, catalog, panel, state, logger),
  });
}

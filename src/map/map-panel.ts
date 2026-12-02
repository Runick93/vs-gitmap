// One editor tab per repository, titled "GitMap · <name>" (FR-008). Talks to its webview with
// the protocol of contracts/webview-protocol.md.
import * as vscode from 'vscode';
import { webviewStrings } from '../l10n/strings';
import {
  PROTOCOL_VERSION,
  parseWebviewMessage,
  type CommandName,
  type ExtensionMessage,
  type ThemeKind,
  type WebviewMessage,
} from '../shared/protocol';
import { readCommitDetail } from '../git/commit-detail';
import { readRepoLayout } from '../git/refs';
import { watchRefs } from '../watch/ref-watcher';
import { GitError } from '../git/runner';
import type { Logger } from '../shared/log';
import { DEFAULT_STRIP_HEIGHT, savedStripHeight } from '../shared/strip-limits';
import type { CommitDetail, RepoEntry, TestMessageEvent, ViewState } from '../shared/types';
import type { BranchesInput } from '../views/branches-model';
import type { BranchesController } from '../views/branches-view';
import type { ChangesController } from '../views/changes-view';
import type { DetailsController } from '../views/details-view';
import { checkRepository, type GraphClient } from './commit-service';
import type { NoData } from './nodata';
import { resolveGitPath } from './git-path';
import { buildWebviewHtml, createNonce } from './html';

export const MAP_VIEW_TYPE = 'gitmap.map';
export const STRIP_HEIGHT_KEY = 'gitmap.stripHeight';
/** Details kept per map, so that going back to a commit does not read it again. */
const DETAIL_CACHE_SIZE = 64;

export interface MapPanelDeps {
  context: vscode.ExtensionContext;
  logger: Logger;
  /** Reads the history and lays it out in a worker thread. */
  graph: GraphClient;
  /** The "Commit changes" view, told what is selected. */
  changes: ChangesController;
  /** The "Commit details" tab of the panel, told what is selected (RF-47). */
  details: DetailsController;
  /** The "Branches" view, told which branches the map has and which are hidden. */
  branches: BranchesController;
  /** Reports every message of both directions (only listened to by the test harness). */
  emit(event: TestMessageEvent): void;
}

/** Where the details of the commit go (RF-47): the panel unless the setting says the editor. */
function detailsInPanel(): boolean {
  return (
    vscode.workspace.getConfiguration('gitmap').get<string>('detailsLocation', 'panel') !== 'editor'
  );
}

function themeKind(): ThemeKind {
  switch (vscode.window.activeColorTheme.kind) {
    case vscode.ColorThemeKind.Light:
      return 'light';
    case vscode.ColorThemeKind.HighContrast:
      return 'hc';
    case vscode.ColorThemeKind.HighContrastLight:
      return 'hc-light';
    default:
      return 'dark';
  }
}

class MapPanel {
  readonly panel: vscode.WebviewPanel;
  private readonly subscriptions: vscode.Disposable[] = [];
  private disposed = false;
  /** Identifies the current load, so a slow answer of an old one is dropped. */
  private generation = 0;
  private loading: AbortController | null = null;
  /** The commits of the map, by hash: the only ones whose detail may be read (FR-026). */
  private known = new Set<string>();
  private incoming = new Set<string>();
  /** The commit selected in this map, or null (read by the "Commit changes" view later). */
  private selected: string | null = null;
  private readonly details = new Map<string, CommitDetail>();
  /**
   * The last view the webview reported (zoom, pan, selection). The webview is destroyed when its
   * tab is hidden and built again when it is shown, so the extension gives it back (FR-009).
   */
  private lastViewState: ViewState | null;
  /** Watches the references of the repository; created once the repository was read. */
  private watcher: vscode.Disposable | null = null;
  /** The map changed on disk while its tab was hidden: it is read again when shown (FR-018). */
  private stale = false;
  /** A map was drawn already: a failed update leaves it as it is (research R16). */
  private hasMap = false;
  /** The branches the map told the "Branches" view about, kept while its tab is hidden. */
  private branchesNow: BranchesInput | null = null;
  /** A branch to go to as soon as the webview is built again (its tab was hidden). */
  private pendingGoTo: string | null = null;

  constructor(
    readonly entry: RepoEntry,
    private readonly deps: MapPanelDeps,
    onDispose: () => void,
    /** A panel VS Code restored after a restart, and the view it had (FR-011). */
    restored?: { panel: vscode.WebviewPanel; state: ViewState },
  ) {
    const webviewRoot = vscode.Uri.joinPath(deps.context.extensionUri, 'dist', 'webview');
    const options = { enableScripts: true, localResourceRoots: [webviewRoot] };
    this.lastViewState = restored?.state ?? null;
    if (restored) {
      this.panel = restored.panel;
      this.panel.title = `GitMap · ${entry.name}`;
      this.panel.webview.options = options;
    } else {
      this.panel = vscode.window.createWebviewPanel(
        MAP_VIEW_TYPE,
        `GitMap · ${entry.name}`,
        vscode.ViewColumn.Active,
        options,
      );
    }
    const { webview } = this.panel;
    webview.html = buildWebviewHtml({
      cspSource: webview.cspSource,
      nonce: createNonce(),
      scriptUri: webview.asWebviewUri(vscode.Uri.joinPath(webviewRoot, 'main.js')).toString(),
      styleUri: webview.asWebviewUri(vscode.Uri.joinPath(webviewRoot, 'styles.css')).toString(),
      title: this.panel.title,
      lang: vscode.env.language,
    });

    this.subscriptions.push(
      webview.onDidReceiveMessage((raw: unknown) => void this.onMessage(raw)),
      this.panel.onDidChangeViewState(() => {
        // A tab shown again that changed while it was hidden is read now.
        if (this.panel.visible && this.stale) void this.refresh();
        if (this.panel.active) this.deps.branches.activate(this.entry);
      }),
      this.panel.onDidDispose(() => {
        this.disposed = true;
        this.deps.branches.forget(this.entry);
        this.deps.details.forget(this.entry);
        this.watcher?.dispose();
        this.generation++;
        this.loading?.abort();
        for (const subscription of this.subscriptions) subscription.dispose();
        onDispose();
      }),
    );
  }

  /**
   * Hides a branch of this map, or shows it again (RF-40). A visible map does it itself and tells
   * the view back; a hidden one has no webview, so its saved view and the view are updated here.
   */
  toggleBranch(name: string): void {
    if (this.panel.visible) {
      this.send({ type: 'toggleBranch', name });
      return;
    }
    const now = this.branchesNow;
    if (!now) return;
    const hidden = now.hidden.includes(name)
      ? now.hidden.filter((branch) => branch !== name)
      : [...now.hidden, name];
    this.branchesNow = { ...now, hidden };
    if (this.lastViewState) this.lastViewState = { ...this.lastViewState, hiddenBranches: hidden };
    this.deps.branches.set(this.entry, this.branchesNow);
  }

  /**
   * Takes the map to where a branch was born (RF-50). A map in view does it itself; a hidden one is
   * shown first and is told once its webview is ready, since a message sent before is lost.
   */
  goToBranch(name: string): void {
    if (this.panel.visible) {
      this.send({ type: 'goToBranch', name });
      return;
    }
    this.pendingGoTo = name;
    this.panel.reveal(undefined, true);
  }

  /** The commit selected in this map, if any. */
  get selection(): string | null {
    return this.selected;
  }

  /** Reads the repository again and redraws the map (FR-019). */
  refresh(): Promise<void> {
    return this.load(true);
  }

  /** What the watcher saw: a map in view is read again, a hidden one is only marked (FR-018). */
  private onRepoChanged(): void {
    if (this.disposed) return;
    if (this.panel.visible) void this.refresh();
    else this.stale = true;
  }

  /** Starts watching the references, once the repository is known to be readable. */
  private async watchRepo(cwd: string, gitPath: string): Promise<void> {
    if (this.watcher || this.disposed) return;
    try {
      const layout = await readRepoLayout({ cwd, gitPath });
      if (!layout || this.watcher || this.disposed) return;
      this.watcher = watchRefs(
        cwd,
        layout,
        () => this.onRepoChanged(),
        (error) => this.deps.logger.warn(`map: the watcher failed (${String(error)})`),
      );
    } catch {
      // Without a watcher the map still refreshes by hand.
      this.deps.logger.warn('map: could not watch the references of the repository');
    }
  }

  /** Asks the webview to do something it owns, such as fitting the view. */
  command(name: CommandName): void {
    this.send({ type: 'command', name });
  }

  private send(message: ExtensionMessage): void {
    if (this.disposed) return;
    this.deps.emit({ repoKey: this.entry.key, direction: 'toWebview', message });
    if (message.type === 'commitDetail' && detailsInPanel()) {
      this.deps.details.detail(this.entry, message.hash, message.detail, message.error);
    }
    void this.panel.webview.postMessage(message);
  }

  /** Handles a message as if the webview had sent it (the integration tests play the webview). */
  deliver(raw: unknown): Promise<void> {
    return this.onMessage(raw);
  }

  /** The height saved for the strip, or the starting one. */
  private stripHeight(): number {
    return this.deps.context.globalState.get<number>(STRIP_HEIGHT_KEY, DEFAULT_STRIP_HEIGHT);
  }

  private async onMessage(raw: unknown): Promise<void> {
    const message: WebviewMessage | null = parseWebviewMessage(raw);
    if (!message) {
      this.deps.logger.warn('Ignored an invalid message from the map');
      return;
    }
    this.deps.emit({ repoKey: this.entry.key, direction: 'fromWebview', message });

    switch (message.type) {
      case 'ready':
        await this.start();
        break;
      case 'refresh':
        await this.refresh();
        break;
      case 'openGitSettings':
        await vscode.commands.executeCommand('workbench.action.openSettings', 'gitmap.gitPath');
        break;
      case 'log':
        this.deps.logger[message.level](`map: ${message.message}`);
        break;
      case 'requestDetail':
        await this.sendDetail(message.hash);
        break;
      case 'copyHash':
        // Only a commit of this map is copied (the webview could be sending anything).
        if (this.known.has(message.hash)) await vscode.env.clipboard.writeText(message.hash);
        break;
      case 'selectCommit':
        this.selected = message.hash !== null && this.known.has(message.hash) ? message.hash : null;
        this.deps.changes.select(this.entry, this.selected);
        break;
      case 'openChanges':
        // Only a commit of this map: the webview could be sending anything.
        if (this.known.has(message.hash)) {
          this.selected = message.hash;
          await this.deps.changes.open(this.entry, message.hash);
        }
        break;
      case 'viewState':
        this.lastViewState = message.state;
        break;
      case 'selection':
        // The webview draws no strip when the details are in the panel (RF-47).
        if (detailsInPanel()) this.deps.details.show(this.entry, message.commit);
        break;
      case 'branches':
        this.branchesNow = { items: message.items, hidden: message.hidden, merge: message.merge };
        this.deps.branches.set(this.entry, this.branchesNow);
        if (this.panel.active) this.deps.branches.activate(this.entry);
        break;
      case 'setStripHeight':
        await this.deps.context.globalState.update(
          STRIP_HEIGHT_KEY,
          savedStripHeight(message.height),
        );
        break;
      default:
        // The other messages belong to later stories (search...).
        break;
    }
  }

  /** Answers `requestDetail`: the detail of a commit of the map, or why it could not be read. */
  private async sendDetail(hash: string): Promise<void> {
    if (!this.known.has(hash)) {
      this.send({
        type: 'commitDetail',
        hash,
        error: vscode.l10n.t('This commit is no longer on the map.'),
      });
      return;
    }
    const cached = this.details.get(hash);
    if (cached) {
      this.send({ type: 'commitDetail', hash, detail: cached });
      return;
    }
    try {
      const detail = await readCommitDetail(hash, {
        cwd: this.entry.path,
        gitPath: resolveGitPath(),
        isAvailable: (parent) => this.known.has(parent),
      });
      if (this.disposed) return;
      this.details.set(hash, detail);
      if (this.details.size > DETAIL_CACHE_SIZE) {
        const oldest = this.details.keys().next().value;
        if (oldest !== undefined) this.details.delete(oldest);
      }
      this.send({ type: 'commitDetail', hash, detail });
    } catch (error) {
      if (this.disposed) return;
      const kind = error instanceof GitError ? error.kind : 'unexpected';
      this.deps.logger.warn(`map: could not read the detail of a commit (${kind})`);
      this.send({
        type: 'commitDetail',
        hash,
        error: vscode.l10n.t('Could not read the commit details.'),
      });
    }
  }

  /** Answers `ready` with `init` and loads the map. */
  private async start(): Promise<void> {
    this.send({
      type: 'init',
      protocolVersion: PROTOCOL_VERSION,
      repo: { name: this.entry.name, path: this.entry.path },
      theme: themeKind(),
      reduceMotion:
        vscode.workspace.getConfiguration('workbench').get<string>('reduceMotion') === 'on',
      stripHeight: this.stripHeight(),
      detailsInPanel: detailsInPanel(),
      l10n: webviewStrings(),
      state: this.lastViewState,
    });
    await this.load(false);
    if (this.pendingGoTo !== null) {
      const name = this.pendingGoTo;
      this.pendingGoTo = null;
      this.send({ type: 'goToBranch', name });
    }
  }

  private sendNoData(noData: NoData): void {
    this.send({
      type: 'status',
      status: 'nodata',
      reason: noData.reason,
      ...(noData.detail ? { detail: noData.detail } : {}),
    });
  }

  /**
   * Checks the repository and, if it can be shown, reads its history in the worker and sends it
   * in blocks: loading (or updating, on a refresh), blocks, end, ready (or no data and why).
   */
  private async load(refresh: boolean): Promise<void> {
    this.loading?.abort();
    const controller = new AbortController();
    this.loading = controller;
    const generation = ++this.generation;
    const stale = (): boolean => this.disposed || generation !== this.generation;
    this.stale = false;

    this.send({ type: 'status', status: refresh ? 'updating' : 'loading' });
    const cwd = this.entry.path;
    const gitPath = resolveGitPath();

    const check = await checkRepository({ cwd, gitPath });
    if (stale()) return;
    if (check.status === 'nodata') {
      if (this.keepsLastMap(refresh, check.reason)) this.keepLastMap();
      else this.sendNoData(check);
      return;
    }
    void this.watchRepo(cwd, gitPath);

    const result = await this.deps.graph.load(
      { cwd, gitPath, recenterOnHead: refresh },
      {
        onBlock: (message) => {
          if (stale()) return;
          // The hashes of the map are collected as the blocks arrive.
          if (message.first) this.incoming = new Set();
          for (const hash of message.commits.hash) this.incoming.add(hash);
          this.send(message);
        },
        onEnd: (message) => {
          if (stale()) return;
          // The new map replaces the old one; what was read of its parents is read again.
          this.known = this.incoming;
          this.details.clear();
          if (this.selected !== null && !this.known.has(this.selected)) {
            // The commit is gone: the view says so and the diffs already open stay as they are.
            this.deps.changes.gone(this.entry, this.selected);
            this.selected = null;
          }
          this.send(message);
        },
      },
      controller.signal,
    );
    if (stale()) return;
    if (result.ok) {
      this.hasMap = true;
      this.send({ type: 'status', status: 'ready' });
    } else if (this.keepsLastMap(refresh, result.noData.reason)) this.keepLastMap();
    else this.sendNoData(result.noData);
  }

  /**
   * A failed update leaves the last valid map on screen (the next change or "Refresh" tries
   * again); only a folder that is gone replaces it with "No Data" (research R16).
   */
  private keepsLastMap(refresh: boolean, reason: NoData['reason']): boolean {
    return refresh && this.hasMap && reason !== 'missing';
  }

  private keepLastMap(): void {
    this.send({ type: 'status', status: 'ready' });
    void vscode.window.showWarningMessage(
      vscode.l10n.t('The map could not be updated: the last valid one is still shown.'),
    );
  }
}

/** The open maps, at most one per repository (FR-008). */
export class MapPanels implements vscode.Disposable {
  private readonly panels = new Map<string, MapPanel>();

  constructor(private readonly deps: MapPanelDeps) {}

  /** Opens the map of `entry`, or focuses the one that is already open. */
  show(entry: RepoEntry): 'opened' | 'focused' {
    const existing = this.panels.get(entry.key);
    if (existing) {
      existing.panel.reveal(undefined, false);
      return 'focused';
    }
    this.panels.set(entry.key, new MapPanel(entry, this.deps, () => this.panels.delete(entry.key)));
    return 'opened';
  }

  /** Handles a message as if the webview of the map of `key` had sent it (tests only). */
  async deliver(key: string, raw: unknown): Promise<void> {
    await this.panels.get(key)?.deliver(raw);
  }

  /** Opens a map VS Code restored, with the view it had; one per repository, as `show`. */
  restore(entry: RepoEntry, panel: vscode.WebviewPanel, state: ViewState): boolean {
    if (this.panels.has(entry.key)) return false;
    this.panels.set(
      entry.key,
      new MapPanel(entry, this.deps, () => this.panels.delete(entry.key), { panel, state }),
    );
    return true;
  }

  /** Hides or shows a branch in the map of the repository `key`. */
  toggleBranch(key: string, name: string): void {
    this.panels.get(key)?.toggleBranch(name);
  }

  /** Takes the map of the repository `key` to the origin of a branch. */
  goToBranch(key: string, name: string): void {
    this.panels.get(key)?.goToBranch(name);
  }

  /** The keys of the open maps. */
  keys(): string[] {
    return [...this.panels.keys()];
  }

  /** Sends a command to the map that has the focus, or else to the one that is visible. */
  command(name: CommandName): boolean {
    const maps = [...this.panels.values()];
    const target = maps.find((map) => map.panel.active) ?? maps.find((map) => map.panel.visible);
    target?.command(name);
    return target !== undefined;
  }

  /** Reads again the map that has the focus, or else the one that is visible. */
  refresh(): void {
    const maps = [...this.panels.values()];
    const target = maps.find((map) => map.panel.active) ?? maps.find((map) => map.panel.visible);
    void target?.refresh();
  }

  /** The map that has the focus, or else the one that is visible, and its selected commit. */
  selection(): { entry: RepoEntry; hash: string } | null {
    const maps = [...this.panels.values()];
    const map = maps.find((m) => m.panel.active) ?? maps.find((m) => m.panel.visible);
    return map && map.selection !== null ? { entry: map.entry, hash: map.selection } : null;
  }

  has(key: string): boolean {
    return this.panels.has(key);
  }

  close(key: string): void {
    this.panels.get(key)?.panel.dispose();
  }

  closeAll(): void {
    for (const panel of [...this.panels.values()]) panel.panel.dispose();
  }

  dispose(): void {
    this.closeAll();
  }
}

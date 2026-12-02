// Webview entry point. Runs in the browser of the webview: no `vscode` module, no Node.
// Receives the history from the extension, draws the map on a canvas and shows the states
// ("Loading…", "No Data") over it.
import {
  PROTOCOL_VERSION,
  parseExtensionMessage,
  validateViewState,
  type ExtensionMessage,
  type StatusName,
} from '../shared/protocol';
import type { NoDataReason } from '../shared/types';
import { MapCanvas } from './canvas-renderer';
import { announceSelection, ringTime, shouldReduceMotion } from './a11y';
import { buildChrome, updateFooter, type ChromeElements } from './chrome';
import { buildFloatingControl, type FloatingControl } from './floating-control';
import { attachInput } from './input';
import { arrowOf, navigate, scrollIntoView, zoomKey } from './keyboard';
import { branchAt } from './branch-hit';
import { originOf } from './branch-origin';
import { legendEntries } from './legend';
import { findMatches, nextMatch, revealTarget, searchSummary } from './search';
import { computeVisibility, keepSelection, type Visibility } from './visibility';
import {
  HIT_RADIUS,
  MARGIN_X,
  MARGIN_Y,
  X_STEP,
  worldX,
  worldY,
  type Bounds,
  type Size,
} from './geometry';
import { buildHitGrid, commitTitle, hitTest, type HitGrid } from './hit-test';
import { SnapshotAssembler, loadSavedView, viewToState, type MapData } from './state';
import { renderStatusView } from './status-view';
import { attachStripResize, type StripCommit } from './strip';
import { DEFAULT_STRIP_HEIGHT, shownStripHeight } from './strip-height';
import { paletteFor, readUiColors, themeFromClasses, type Palette, type UiColors } from './theme';
import { centerOn, fitView, resetView, screenToWorld, stepZoom, type Viewport } from './viewport';

interface VsCodeApi {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

const vscode = acquireVsCodeApi();
const app = document.getElementById('app');
const assembler = new SnapshotAssembler();

let strings: Record<string, string> = {};
let repo = { name: '', path: '' };
let reduceMotion = false;
/** The details of the commit are in the panel, so the map draws no strip (RF-47). */
let detailsInPanel = false;

let chrome: ChromeElements | null = null;
let mapCanvas: MapCanvas | null = null;
let floating: FloatingControl | null = null;
let detachInput: (() => void) | null = null;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let area: Size = { width: 0, height: 0 };
let data: MapData | null = null;
let view: Viewport = { zoom: 1, panX: 0, panY: 0 };
let hitGrid: HitGrid | null = null;
/** The selected commit by hash, and the node that was clicked (a repeated node of develop counts). */
let selectedHash: string | null = null;
let selectedNode = -1;
/** The height of the strip that was chosen; what is shown may be smaller in a low editor. */
let chosenStripHeight = DEFAULT_STRIP_HEIGHT;
let hoverFrame = 0;
/** The branches hidden from the legend, and what is left of the map because of them (FR-040). */
let hiddenBranches = new Set<string>();
let visibility: Visibility | null = null;
/** The matches of the search (nodes of real commits, most recent first) and the one shown. */
let matches: number[] = [];
let matchAt = -1;
let status: StatusName = 'loading';
let reason: NoDataReason | undefined;
let detail: { required?: string; installed?: string } | undefined;

/** The view must be placed (first load, or an update that asks to recentre) once there is room. */
let needsPlacement = false;
let keepZoomOnPlacement = false;
/** The first frame of the current load has not been reported yet. */
let reportPending = false;
let loadStartedAt = 0;
let frame = 0;

let palette: Palette = paletteFor('dark');
let ui: UiColors = readUiColors(getComputedStyle(document.documentElement));

const t = (key: string): string => strings[key] ?? key;

/** How far from the edge of the map a node selected with the keyboard is kept, in pixels. */
const KEEP_IN_VIEW_MARGIN = 60;

function readTheme(): void {
  palette = paletteFor(themeFromClasses(document.body.classList));
  ui = readUiColors(getComputedStyle(document.documentElement));
}

function focusPoint(map: MapData): { x: number; y: number } {
  const commit = map.commits[map.focusIndex];
  return commit ? { x: worldX(commit.x), y: worldY(commit.lane) } : { x: MARGIN_X, y: MARGIN_Y };
}

function contentBounds(map: MapData): Bounds {
  const lastRank = map.ranks[map.ranks.length - 1] ?? 0;
  return {
    minX: MARGIN_X - 60,
    maxX: worldX(lastRank) + 1.5 * X_STEP,
    minY: MARGIN_Y - 60,
    maxY: worldY(Math.max(0, map.lanes.length - 1)) + 60,
  };
}

/** Changes the view, and shows, draws and saves it. */
function setView(next: Viewport): void {
  view = next;
  needsPlacement = false;
  floating?.update(view.zoom);
  invalidate();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveView, 250);
}

/** The zoom and the pan survive the map being hidden and shown again (FR-009). */
function saveView(): void {
  const previous = validateViewState(vscode.getState());
  const state = viewToState(
    repo.path,
    view,
    previous?.repoKey === repo.path ? previous : null,
    selectedHash,
    { hiddenBranches: [...hiddenBranches], search: chrome?.search.value ?? '' },
  );
  vscode.setState(state);
  vscode.postMessage({ type: 'viewState', state });
}

function placeView(): void {
  if (!data || area.width === 0 || area.height === 0) return;
  // The first view, and the one after an update, is centred on HEAD (FR-009, FR-023).
  view = centerOn(focusPoint(data), area, keepZoomOnPlacement ? view.zoom : 1);
  needsPlacement = false;
  floating?.update(view.zoom);
}

function fit(): void {
  if (data) setView(fitView(contentBounds(data), area, focusPoint(data)));
}

function reset(): void {
  if (data) setView(resetView(focusPoint(data), area));
}

const systemMotion =
  typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

/** Reduced motion: `workbench.reduceMotion` of VS Code, or the preference of the system (AC-65). */
function motionReduced(): boolean {
  return shouldReduceMotion(reduceMotion, systemMotion?.matches ?? false);
}

/** The selection ring only turns while the selected node is in view and the map is shown. */
function ringIsTurning(): boolean {
  if (selectedNode < 0 || !data || motionReduced() || document.visibilityState !== 'visible') {
    return false;
  }
  const commit = data.commits[selectedNode];
  if (!commit) return false;
  const x = worldX(commit.x) * view.zoom + view.panX;
  const y = worldY(commit.lane) * view.zoom + view.panY;
  return x >= 0 && y >= 0 && x <= area.width && y <= area.height;
}

function paint(): void {
  frame = 0;
  if (!mapCanvas || area.width === 0 || area.height === 0) return;
  if (needsPlacement) placeView();
  const pixelRatio = window.devicePixelRatio || 1;
  mapCanvas.resize(area, pixelRatio);
  mapCanvas.draw({
    data,
    view,
    area,
    pixelRatio,
    palette,
    ui,
    t,
    selected: selectedNode,
    visibility,
    ringTime: ringTime(performance.now(), motionReduced(), selectedNode >= 0),
  });
  if (reportPending && data) {
    reportPending = false;
    vscode.postMessage({
      type: 'rendered',
      ms: Math.round(performance.now() - loadStartedAt),
      commits: data.commits.length,
    });
  }
  if (ringIsTurning()) invalidate();
}

function invalidate(): void {
  if (frame === 0) frame = requestAnimationFrame(paint);
}

/** What the strip shows of a node, from what the map already knows (FR-026). */
function stripCommitOf(map: MapData, node: number): StripCommit | null {
  const clicked = map.commits[node];
  if (!clicked) return null;
  // A repeated node of develop means the real commit, which holds the line and the parents.
  const realIndex = clicked.ghostOf === -1 ? node : clicked.ghostOf;
  const real = map.commits[realIndex];
  if (!real) return null;
  const refs = [
    ...(map.refsByCommit.get(realIndex) ?? []),
    ...(map.refsByCommit.get(map.ghostByReal.get(realIndex) ?? -1) ?? []),
  ].flatMap((ref) =>
    ref.kind === 'branch' || ref.kind === 'tag' ? [{ name: ref.name, kind: ref.kind }] : [],
  );
  return {
    hash: real.hash,
    short: real.short,
    kind: real.kind,
    branch: map.lineOfCommit[realIndex]?.branch ?? null,
    title: real.subject === '' ? real.short : real.subject,
    refs,
    parents: real.parents.map((parent) => {
      const found = parent < 0 ? undefined : map.commits[parent];
      return found ? { short: found.short, available: true } : { short: '…', available: false };
    }),
  };
}

/** Selects the node `index` (or nothing, with -1) and asks for the detail of its commit. */
function select(index: number): void {
  const next = data ? stripCommitOf(data, index) : null;
  if (chrome && (next === null || selectedNode !== index)) {
    announceSelection(
      chrome.announcer,
      next ? { short: next.short, title: next.title, branch: next.branch } : null,
      t,
    );
  }
  if (!next) {
    if (selectedHash === null) return;
    selectedHash = null;
    selectedNode = -1;
    chrome?.stripApi.show(null);
    vscode.postMessage({ type: 'selectCommit', hash: null });
    vscode.postMessage({ type: 'selection', commit: null });
  } else {
    if (selectedNode === index) return;
    const changed = selectedHash !== next.hash;
    selectedHash = next.hash;
    selectedNode = index;
    chrome?.stripApi.show(next);
    if (changed) {
      vscode.postMessage({ type: 'selection', commit: next });
      vscode.postMessage({ type: 'selectCommit', hash: next.hash });
      vscode.postMessage({ type: 'requestDetail', hash: next.hash });
    }
  }
  invalidate();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveView, 250);
}

/** Keeps the selection after the map was replaced: it goes if its commit is gone. */
function revalidateSelection(map: MapData): void {
  if (selectedHash === null) return;
  const index = map.indexByHash.get(selectedHash);
  if (index === undefined) {
    select(-1);
    return;
  }
  // The same commit, found again; the strip keeps what it shows (and its scroll).
  selectedNode = index;
  const next = stripCommitOf(map, index);
  if (next) {
    chrome?.stripApi.show(next);
    // The commit may have moved, or its refs changed: the panel gets what the map knows now.
    vscode.postMessage({ type: 'selection', commit: next });
  }
}

function nodeAt(event: MouseEvent): number {
  if (!chrome || !data || !hitGrid) return -1;
  const rect = chrome.area.getBoundingClientRect();
  const point = screenToWorld(view, { x: event.clientX - rect.left, y: event.clientY - rect.top });
  return hitTest(hitGrid, data, point, {
    radius: HIT_RADIUS / view.zoom,
    hidden: (index) => visibility !== null && visibility.commits[index] !== true,
  });
}

/** The height of the strip that is drawn, which depends on the room the editor leaves. */
function applyStripHeight(): void {
  if (!chrome) return;
  const available = chrome.area.clientHeight + chrome.strip.offsetHeight;
  chrome.strip.style.height = `${shownStripHeight(chosenStripHeight, available)}px`;
}

function scheduleSave(): void {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveView, 250);
}

/** Works out what the hidden branches leave on the map, and drops a selection that went away. */
function applyVisibility(): void {
  visibility = data && hiddenBranches.size > 0 ? computeVisibility(data, hiddenBranches) : null;
  if (visibility && selectedNode >= 0 && keepSelection(visibility, selectedNode) === -1) select(-1);
  refreshLegend();
  invalidate();
}

/** Goes to where a branch was born: its first commit is selected and centred (RF-50). */
function goToBranch(name: string): void {
  if (!data) return;
  const node = originOf(data, name);
  if (node === null) return;
  // A hidden branch is shown again so that there is something to go to.
  if (hiddenBranches.delete(name)) {
    applyVisibility();
    scheduleSave();
  }
  select(node);
  const commit = data.commits[node];
  if (commit) {
    setView(
      centerOn({ x: worldX(commit.x), y: worldY(commit.lane) }, area, Math.max(1, view.zoom)),
    );
  }
}

/** Hides a branch, or shows it again, from the "Branches" view (FR-040). */
function toggleBranch(name: string): void {
  if (hiddenBranches.has(name)) hiddenBranches.delete(name);
  else hiddenBranches.add(name);
  applyVisibility();
  scheduleSave();
}

function showSearchSummary(): void {
  if (!chrome) return;
  const text = chrome.search.value.trim();
  chrome.searchStatus.textContent =
    text.length < 4 && matches.length === 0 ? '' : searchSummary(matchAt, matches.length, t);
}

/** Selects the match number `position` and centres the view on it (FR-041). */
function goToMatch(position: number): void {
  if (!data) return;
  const real = matches[position];
  if (real === undefined) return;
  matchAt = position;
  const current = visibility ?? computeVisibility(data, hiddenBranches);
  const target = revealTarget(data, current, real);
  // A commit of a hidden branch that is seen nowhere else brings its branch back.
  if (target.unhide !== null && hiddenBranches.delete(target.unhide)) applyVisibility();
  select(target.node);
  const commit = data.commits[target.node];
  if (commit) {
    setView(
      centerOn({ x: worldX(commit.x), y: worldY(commit.lane) }, area, Math.max(1, view.zoom)),
    );
  }
  showSearchSummary();
}

/** Looks for what is typed in the field; with no match the selection and the view stay as they are. */
function runSearch(): void {
  if (!chrome) return;
  matches = data ? findMatches(data, chrome.search.value) : [];
  matchAt = -1;
  if (matches.length > 0) goToMatch(0);
  else showSearchSummary();
  scheduleSave();
}

function focusSearch(): void {
  chrome?.search.focus();
  chrome?.search.select();
}

/** Tells the "Branches" view which branches there are, their colours and which are hidden. */
function refreshLegend(): void {
  const shown = data !== null && status !== 'nodata';
  vscode.postMessage({
    type: 'branches',
    items: shown && data ? legendEntries(data, palette) : [],
    hidden: [...hiddenBranches],
    merge: palette.merge,
  });
}

function refreshStates(): void {
  if (!chrome) return;
  const showOverlay = status === 'loading' || status === 'nodata' || data === null;
  chrome.overlay.hidden = !showOverlay;
  if (showOverlay) {
    renderStatusView(
      chrome.overlay,
      { status, reason, detail, repoName: repo.name, repoPath: repo.path },
      { t, openGitSettings: () => vscode.postMessage({ type: 'openGitSettings' }) },
    );
  } else {
    chrome.overlay.replaceChildren();
  }
  refreshLegend();
  updateFooter(
    chrome,
    { status, branches: data?.counts.branches, commits: data?.counts.commits },
    t,
  );
}

function buildUi(stripHeight: number): void {
  if (!app) return;
  chrome = buildChrome(app, {
    t,
    onRefresh: () => vscode.postMessage({ type: 'refresh' }),
    onFit: fit,
    onCopyHash: (hash) => vscode.postMessage({ type: 'copyHash', hash }),
    onViewChanges: (hash) => vscode.postMessage({ type: 'openChanges', hash }),
  });
  floating = buildFloatingControl({
    t,
    onZoomOut: () => setView(stepZoom(view, -1, area)),
    onZoomIn: () => setView(stepZoom(view, 1, area)),
    onReset: reset,
  });
  floating.update(view.zoom);
  chrome.floating.replaceChildren(floating.element);
  detachInput?.();
  detachInput = attachInput(chrome.area, { getView: () => view, setView, onReset: reset });
  chosenStripHeight = stripHeight;
  attachStripResize(chrome.stripApi.grip, {
    getHeight: () => chrome?.strip.offsetHeight ?? chosenStripHeight,
    getAvailable: () => (chrome ? chrome.area.clientHeight + chrome.strip.offsetHeight : 0),
    onChange: (height) => {
      chosenStripHeight = height;
      applyStripHeight();
    },
    onCommit: (height) => vscode.postMessage({ type: 'setStripHeight', height }),
  });
  chrome.area.addEventListener('click', (event) => {
    // Only a click on the map itself: the buttons over it have their own meaning.
    if (event.target === chrome?.canvas) select(nodeAt(event));
  });
  // Double click on a node and `Enter` with the map focused open the changes of the commit.
  chrome.area.addEventListener('dblclick', (event) => {
    if (event.target !== chrome?.canvas) return;
    select(nodeAt(event));
    if (selectedHash !== null) vscode.postMessage({ type: 'openChanges', hash: selectedHash });
  });
  chrome.area.addEventListener('keydown', (event) => {
    // Only with the map itself focused: the fields and buttons keep their own keys.
    if (event.target !== chrome?.area || !data) return;
    const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
    const arrow = plain ? arrowOf(event.key) : null;
    if (arrow) {
      event.preventDefault();
      const node = navigate(data, visibility, selectedNode, arrow);
      if (node >= 0 && node !== selectedNode) select(node);
      const commit = data.commits[selectedNode];
      if (commit) {
        const moved = scrollIntoView(
          view,
          area,
          { x: worldX(commit.x), y: worldY(commit.lane) },
          KEEP_IN_VIEW_MARGIN,
        );
        if (moved !== view) setView(moved);
      }
      return;
    }
    const zoom = zoomKey(event);
    if (zoom !== 0) {
      event.preventDefault();
      setView(stepZoom(view, zoom, area));
    }
  });
  chrome.area.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.target !== chrome?.area || selectedHash === null) return;
    event.preventDefault();
    vscode.postMessage({ type: 'openChanges', hash: selectedHash });
  });
  chrome.area.addEventListener('mousemove', (event) => {
    if (hoverFrame !== 0) return;
    hoverFrame = requestAnimationFrame(() => {
      hoverFrame = 0;
      if (!chrome) return;
      const node = event.buttons === 0 ? nodeAt(event) : -1;
      if (!data) {
        chrome.area.title = '';
        return;
      }
      if (node >= 0) {
        chrome.area.title = commitTitle(data, node);
        return;
      }
      // Over no commit: the name of the branch whose line is under the cursor (RF-48).
      const rect = chrome.area.getBoundingClientRect();
      const point = screenToWorld(view, {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
      chrome.area.title =
        event.buttons === 0 ? (branchAt(data, point, view.zoom, visibility) ?? '') : '';
    });
  });
  chrome.search.addEventListener('input', runSearch);
  chrome.search.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      const next = nextMatch(matchAt, matches.length);
      if (next >= 0) goToMatch(next);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      if (chrome) chrome.search.value = '';
      runSearch();
    }
  });
  // Ctrl+F (Cmd+F) with the map focused takes the cursor to the search field.
  chrome.area.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() === 'f' && (event.ctrlKey || event.metaKey) && !event.altKey) {
      event.preventDefault();
      focusSearch();
    }
  });
  mapCanvas = new MapCanvas(chrome.canvas);
  new ResizeObserver(() => {
    if (!chrome) return;
    area = { width: chrome.area.clientWidth, height: chrome.area.clientHeight };
    applyStripHeight();
    invalidate();
  }).observe(chrome.area);
  applyStripHeight();
  area = { width: chrome.area.clientWidth, height: chrome.area.clientHeight };
}

function handle(message: ExtensionMessage): void {
  switch (message.type) {
    case 'init':
      strings = message.l10n;
      repo = message.repo;
      reduceMotion = message.reduceMotion;
      detailsInPanel = message.detailsInPanel;
      // The view the extension kept (the tab was hidden or VS Code restarted) is the one to restore.
      if (message.state) vscode.setState(message.state);
      buildUi(message.stripHeight);
      chrome?.strip.classList.toggle('strip-hidden', detailsInPanel);
      readTheme();
      status = 'loading';
      reason = undefined;
      detail = undefined;
      if (message.protocolVersion !== PROTOCOL_VERSION) {
        // An unknown protocol version is shown as "No Data" instead of failing.
        status = 'nodata';
        reason = 'corrupt';
      }
      refreshStates();
      invalidate();
      break;
    case 'status':
      status = message.status;
      reason = message.reason;
      detail = message.detail;
      if (status === 'nodata') data = null;
      refreshStates();
      invalidate();
      break;
    case 'snapshot':
      if (message.first) loadStartedAt = performance.now();
      assembler.apply(message);
      break;
    case 'snapshotEnd': {
      const map = assembler.finish(message);
      if (!map) {
        data = null;
        status = 'nodata';
        reason = 'corrupt';
      } else {
        const firstMap = data === null;
        data = map;
        hitGrid = buildHitGrid(map);
        needsPlacement = firstMap || map.recenterOnHead;
        keepZoomOnPlacement = !firstMap;
        // A view saved by the webview (it was hidden and shown again) comes back as it was.
        const saved = firstMap ? loadSavedView(vscode.getState(), repo.path) : null;
        if (saved) {
          view = saved;
          needsPlacement = false;
          floating?.update(view.zoom);
        }
        reportPending = true;
        if (firstMap) {
          // What was hidden and searched survives the tab being hidden and VS Code restarting.
          const savedFilters = validateViewState(vscode.getState());
          if (savedFilters?.repoKey === repo.path) {
            hiddenBranches = new Set(savedFilters.hiddenBranches);
            if (chrome) chrome.search.value = savedFilters.search;
          }
        }
        if (firstMap) {
          // A selection saved with the view (the tab was hidden and shown again) comes back.
          const savedSelection = validateViewState(vscode.getState());
          if (savedSelection?.repoKey === repo.path && savedSelection.selected !== null) {
            const index = map.indexByHash.get(savedSelection.selected);
            if (index !== undefined) select(index);
          }
        } else revalidateSelection(map);
        applyVisibility();
        if (chrome) {
          matches = findMatches(map, chrome.search.value);
          matchAt = matches.length > 0 ? 0 : -1;
          showSearchSummary();
        }
      }
      refreshStates();
      invalidate();
      break;
    }
    case 'commitDetail':
      // The answer for a commit that is no longer the selected one is of no use.
      if (message.hash !== selectedHash) break;
      if (message.detail) chrome?.stripApi.setDetail(message.detail);
      else if (message.error !== undefined) chrome?.stripApi.setError(message.error);
      break;
    case 'command':
      if (message.name === 'fit') fit();
      else if (message.name === 'reset') reset();
      else if (message.name === 'find') focusSearch();
      break;
    case 'toggleBranch':
      toggleBranch(message.name);
      break;
    case 'goToBranch':
      goToBranch(message.name);
      break;
    case 'setReduceMotion':
      reduceMotion = message.value;
      break;
    default:
      break;
  }
}

window.addEventListener('message', (event: MessageEvent<unknown>) => {
  const message = parseExtensionMessage(event.data);
  if (message) handle(message);
});

// A change of theme changes the classes of `body` and the variables of the document.
const themeObserver = new MutationObserver(() => {
  readTheme();
  refreshLegend();
  invalidate();
});
themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });

void reduceMotion;
vscode.postMessage({ type: 'ready', protocolVersion: PROTOCOL_VERSION });

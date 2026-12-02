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
import { buildChrome, updateFooter, type ChromeElements } from './chrome';
import { buildFloatingControl, type FloatingControl } from './floating-control';
import { attachInput } from './input';
import { legendEntries, renderLegend } from './legend';
import { MARGIN_X, MARGIN_Y, X_STEP, worldX, worldY, type Bounds, type Size } from './geometry';
import { SnapshotAssembler, loadSavedView, viewToState, type MapData } from './state';
import { renderStatusView } from './status-view';
import { paletteFor, readUiColors, themeFromClasses, type Palette, type UiColors } from './theme';
import { centerOn, fitView, resetView, stepZoom, type Viewport } from './viewport';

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

let chrome: ChromeElements | null = null;
let mapCanvas: MapCanvas | null = null;
let floating: FloatingControl | null = null;
let detachInput: (() => void) | null = null;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let area: Size = { width: 0, height: 0 };
let data: MapData | null = null;
let view: Viewport = { zoom: 1, panX: 0, panY: 0 };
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
  const state = viewToState(repo.path, view, previous?.repoKey === repo.path ? previous : null);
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

function paint(): void {
  frame = 0;
  if (!mapCanvas || area.width === 0 || area.height === 0) return;
  if (needsPlacement) placeView();
  const pixelRatio = window.devicePixelRatio || 1;
  mapCanvas.resize(area, pixelRatio);
  mapCanvas.draw({ data, view, area, pixelRatio, palette, ui, t, selected: -1, ringTime: 0 });
  if (reportPending && data) {
    reportPending = false;
    vscode.postMessage({
      type: 'rendered',
      ms: Math.round(performance.now() - loadStartedAt),
      commits: data.commits.length,
    });
  }
}

function invalidate(): void {
  if (frame === 0) frame = requestAnimationFrame(paint);
}

function refreshLegend(): void {
  if (!chrome) return;
  if (data && status !== 'nodata') {
    renderLegend(chrome.legend, legendEntries(data, palette), {
      label: t('merge'),
      color: palette.merge,
    });
  } else {
    chrome.legend.replaceChildren();
  }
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
  chrome.strip.style.height = `${stripHeight}px`;
  mapCanvas = new MapCanvas(chrome.canvas);
  new ResizeObserver(() => {
    if (!chrome) return;
    area = { width: chrome.area.clientWidth, height: chrome.area.clientHeight };
    invalidate();
  }).observe(chrome.area);
  area = { width: chrome.area.clientWidth, height: chrome.area.clientHeight };
}

function handle(message: ExtensionMessage): void {
  switch (message.type) {
    case 'init':
      strings = message.l10n;
      repo = message.repo;
      reduceMotion = message.reduceMotion;
      buildUi(message.stripHeight);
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
      }
      refreshStates();
      invalidate();
      break;
    }
    case 'command':
      if (message.name === 'fit') fit();
      else if (message.name === 'reset') reset();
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

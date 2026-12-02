// The frame of the map editor (FR-031): bar with search, "Refresh" and "Fit view"; the map area
// with its usage hint (FR-039); the strip of the selected commit; and the footer (FR-037).
// Built with the DOM API only.
import { fillPlaceholders } from '../shared/nodata-text';
import type { StatusName } from '../shared/protocol';
import { buildStrip, type Strip } from './strip';

export interface ChromeDeps {
  /** Translation of an English text; returns the text itself when there is none. */
  t(key: string): string;
  onRefresh(): void;
  onFit(): void;
  /** Date and time in the language of VS Code; defaults to the language of the page. */
  formatDate?(seconds: number): string;
  onCopyHash?(hash: string): void;
  onViewChanges?(hash: string): void;
}

export interface ChromeElements {
  root: HTMLElement;
  search: HTMLInputElement;
  /** The text "1 of N" or "No results", announced as the user types. */
  searchStatus: HTMLElement;
  area: HTMLElement;
  canvas: HTMLCanvasElement;
  /** Live region that tells a screen reader which commit was selected; not shown on screen. */
  announcer: HTMLElement;
  /** Where the floating control of the zoom is mounted. */
  floating: HTMLElement;
  /** The legend of the branches, over the top left corner of the map. */
  legend: HTMLElement;
  /** Where the states "Loading…" and "No Data" are shown over the map. */
  overlay: HTMLElement;
  strip: HTMLElement;
  /** The content and the behaviour of the strip. */
  stripApi: Strip;
  footerStatus: HTMLElement;
  footerBranches: HTMLElement;
  footerCommits: HTMLElement;
}

export interface FooterModel {
  status: StatusName;
  branches?: number;
  commits?: number;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label: string, action: string, onClick: () => void): HTMLButtonElement {
  const node = element('button', 'button', label);
  node.type = 'button';
  node.dataset.action = action;
  node.addEventListener('click', onClick);
  return node;
}

/** Date and time in the language of the page, which is the one of VS Code (FR-026). */
function defaultFormatDate(seconds: number): string {
  const language = document.documentElement.lang || undefined;
  try {
    return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(seconds * 1000),
    );
  } catch {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(seconds * 1000),
    );
  }
}

export function buildChrome(root: HTMLElement, deps: ChromeDeps): ChromeElements {
  const { t } = deps;
  const frame = element('div', 'frame');

  const bar = element('header', 'bar');
  const titles = element('div', 'bar-titles');
  titles.append(
    element('h1', 'bar-title', t('Branch map')),
    element('p', 'bar-subtitle', t('History and relationships between commits')),
  );
  const search = element('input', 'bar-search');
  search.type = 'search';
  search.placeholder = t('Search hash');
  search.setAttribute('aria-label', t('Search hash'));
  search.autocomplete = 'off';
  search.spellcheck = false;
  const searchStatus = element('span', 'bar-search-status');
  searchStatus.setAttribute('aria-live', 'polite');
  const actions = element('div', 'bar-actions');
  actions.append(
    search,
    searchStatus,
    button(t('Refresh'), 'refresh', deps.onRefresh),
    button(t('Fit view'), 'fit', deps.onFit),
  );
  bar.append(titles, actions);

  const area = element('main', 'area');
  // The map takes the keyboard focus, so that its shortcuts (Ctrl+0) work with it.
  area.tabIndex = 0;
  area.setAttribute('role', 'group');
  area.setAttribute('aria-label', t('Branch map'));
  const announcer = element('div', 'sr-only');
  announcer.setAttribute('aria-live', 'polite');
  announcer.setAttribute('aria-atomic', 'true');
  const canvas = element('canvas', 'canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const legend = element('div', 'legend');
  const floating = element('div', 'floating-slot');
  const overlay = element('div', 'overlay');
  const hint = element(
    'p',
    'hint',
    t('Wheel: zoom · Right click + drag: pan · Click: inspect commit'),
  );
  area.append(canvas, legend, overlay, hint, floating, announcer);

  const stripApi = buildStrip({
    t,
    formatDate: deps.formatDate ?? defaultFormatDate,
    onCopyHash: deps.onCopyHash ?? (() => undefined),
    onViewChanges: deps.onViewChanges ?? (() => undefined),
  });
  const strip = stripApi.element;

  const footer = element('footer', 'footer');
  const footerStatus = element('span', 'footer-status');
  footerStatus.setAttribute('aria-live', 'polite');
  const footerBranches = element('span', 'footer-branches');
  const footerCommits = element('span', 'footer-commits');
  footer.append(
    footerStatus,
    footerBranches,
    footerCommits,
    element('span', 'footer-readonly', t('Read-only')),
  );

  frame.append(bar, area, strip, footer);
  root.replaceChildren(frame);
  return {
    root: frame,
    search,
    searchStatus,
    announcer,
    area,
    canvas,
    floating,
    legend,
    overlay,
    strip,
    stripApi,
    footerStatus,
    footerBranches,
    footerCommits,
  };
}

const STATUS_TEXT: Record<StatusName, string> = {
  loading: 'Loading…',
  ready: 'Up to date',
  updating: 'Updating…',
  nodata: 'No Data',
};

export function updateFooter(
  chrome: ChromeElements,
  model: FooterModel,
  t: (key: string) => string,
): void {
  chrome.footerStatus.textContent = t(STATUS_TEXT[model.status]);
  const showCounts =
    model.status !== 'nodata' && model.branches !== undefined && model.commits !== undefined;
  const count = (value: number | undefined, one: string, many: string): string =>
    showCounts && value !== undefined
      ? fillPlaceholders(t(value === 1 ? one : many), [String(value)])
      : '';
  chrome.footerBranches.textContent = count(
    model.branches,
    '{0} local branch',
    '{0} local branches',
  );
  chrome.footerCommits.textContent = count(model.commits, '{0} commit', '{0} commits');
}

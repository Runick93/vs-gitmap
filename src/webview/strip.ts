// The strip of the selected commit (FR-026, FR-042): above, its branch, kind, short hash (which
// copies the full one) and "View changes"; below, the message with its bullets, which scrolls on
// its own, and a table with the rest of the data. Built with the DOM API only: nothing that comes
// from the repository is ever interpreted as HTML.
import type { CommitDetail, CommitKind, ParentInfo } from '../shared/types';
import { dragStripHeight } from './strip-height';

export interface StripCommit {
  hash: string;
  short: string;
  kind: CommitKind;
  /** The branch of the line of the commit; null for a line without a branch. */
  branch: string | null;
  title: string;
  /** Local branches and tags that point to the commit. */
  refs: ReadonlyArray<{ name: string; kind: 'branch' | 'tag' }>;
  /** The parents the map knows. */
  parents: readonly ParentInfo[];
}

export interface StripDeps {
  /** Translation of an English text; returns the text itself when there is none. */
  t(key: string): string;
  /** Date and time in the language of VS Code; `seconds` is a committer time. */
  formatDate(seconds: number): string;
  onCopyHash(hash: string): void;
  onViewChanges(hash: string): void;
}

export interface Strip {
  element: HTMLElement;
  /** What scrolls when the message does not fit; the rest of the strip stays where it is. */
  message: HTMLElement;
  /** The edge that is dragged to change the height of the strip. */
  grip: HTMLElement;
  /** Shows a commit with what the map knows, or "No selection" for null. */
  show(commit: StripCommit | null): void;
  /** Completes the commit with what was read from the repository; other commits are ignored. */
  setDetail(detail: CommitDetail): void;
  /** Tells that the detail of the shown commit could not be read. */
  setError(text: string): void;
}

/** How long "Hash copied" stays in place of the short hash. */
const COPIED_MS = 2500;
const BULLET = /^[-*] (.*)$/;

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

const SVG = 'http://www.w3.org/2000/svg';

function icon(path: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '12');
  svg.setAttribute('height', '12');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'strip-icon');
  const shape = document.createElementNS(SVG, 'path');
  shape.setAttribute('d', path);
  shape.setAttribute('fill', 'currentColor');
  svg.append(shape);
  return svg;
}

const BRANCH_ICON =
  'M5 3a2 2 0 1 0-1 1.73v4.54A2 2 0 1 0 5 9.5V7.9c.5.6 1.3 1 2.2 1H9a2 2 0 1 0 0-1.5H7.2C6.5 7.4 6 6.9 6 6.2V4.73A2 2 0 0 0 5 3z';
const COPY_ICON =
  'M4 1.5A1.5 1.5 0 0 1 5.5 0h7A1.5 1.5 0 0 1 14 1.5v8A1.5 1.5 0 0 1 12.5 11h-7A1.5 1.5 0 0 1 4 9.5v-8zM2 4v9.5A1.5 1.5 0 0 0 3.5 15H11v-1.5H3.5V4H2z';

/** The message of a commit: its title, then paragraphs and lists of bullets. */
function renderMessage(into: HTMLElement, message: string): void {
  const lines = message.split('\n');
  const nodes: HTMLElement[] = [element('p', 'message-title', lines[0] ?? '')];
  let paragraph: string[] = [];
  let list: HTMLUListElement | null = null;
  const closeParagraph = (): void => {
    if (paragraph.length > 0) nodes.push(element('p', 'message-text', paragraph.join('\n')));
    paragraph = [];
  };
  for (const line of lines.slice(1)) {
    const bullet = BULLET.exec(line);
    if (bullet) {
      closeParagraph();
      if (!list) {
        list = element('ul', 'message-list');
        nodes.push(list);
      }
      list.append(element('li', 'message-item', bullet[1] ?? ''));
    } else if (line.trim() === '') {
      closeParagraph();
      list = null;
    } else {
      list = null;
      paragraph.push(line);
    }
  }
  closeParagraph();
  into.replaceChildren(...nodes);
}

export function buildStrip(deps: StripDeps): Strip {
  const { t } = deps;
  const root = element('section', 'strip');
  const grip = element('div', 'strip-grip');
  grip.setAttribute('role', 'separator');
  grip.setAttribute('aria-orientation', 'horizontal');
  grip.setAttribute('aria-label', t('Resize the commit strip'));
  grip.tabIndex = 0;

  const header = element('div', 'strip-header');
  header.dataset.part = 'header';
  const viewChanges = element('button', 'button strip-view', t('View changes'));
  viewChanges.type = 'button';
  viewChanges.dataset.action = 'view-changes';
  viewChanges.disabled = true;

  // The chip is built once, so that it keeps the keyboard focus after being pressed.
  const chip = element('button', 'strip-chip');
  chip.type = 'button';
  chip.dataset.part = 'hash';
  chip.title = t('Copy hash');
  const chipLabel = document.createTextNode('');
  chip.append(chipLabel, icon(COPY_ICON));

  const body = element('div', 'strip-body');
  const message = element('div', 'strip-message');
  message.dataset.part = 'message';
  // The message takes the keyboard focus, so that it can be scrolled without a mouse.
  message.tabIndex = 0;
  message.setAttribute('role', 'region');
  message.setAttribute('aria-label', t('Commit message'));
  const table = element('dl', 'strip-table');
  table.dataset.part = 'table';
  body.append(message, table);

  const notice = element('p', 'strip-notice');
  notice.dataset.part = 'notice';
  notice.setAttribute('role', 'status');
  root.append(grip, header, body, notice);

  let current: StripCommit | null = null;
  let detail: CommitDetail | null = null;
  let error: string | null = null;
  let copied = false;
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;

  viewChanges.addEventListener('click', () => {
    if (current) deps.onViewChanges(current.hash);
  });
  chip.addEventListener('click', () => {
    if (!current) return;
    const hash = current.hash;
    deps.onCopyHash(hash);
    copied = true;
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => {
      copied = false;
      if (current?.hash === hash) renderHeader();
    }, COPIED_MS);
    renderHeader();
  });

  function renderHeader(): void {
    const children: Node[] = [];
    if (!current) {
      children.push(element('p', 'strip-title', t('No selection')), viewChanges);
      header.replaceChildren(...children);
      return;
    }
    if (current.branch !== null) {
      const pill = element('span', 'strip-pill');
      pill.dataset.part = 'branch';
      pill.append(icon(BRANCH_ICON), document.createTextNode(current.branch));
      children.push(pill);
    }
    const kind = element(
      'span',
      `strip-kind strip-kind-${current.kind}`,
      current.kind === 'merge' ? t('Merge') : current.kind === 'revert' ? t('Revert') : t('Commit'),
    );
    kind.dataset.part = 'kind';
    chipLabel.textContent = copied ? t('Hash copied') : current.short;
    children.push(kind, chip, viewChanges);
    header.replaceChildren(...children);
  }

  function row(name: string, label: string, value: string): HTMLElement {
    const item = element('div', 'strip-row');
    item.dataset.row = name;
    item.append(element('dt', 'strip-label', label), element('dd', 'strip-value', value));
    return item;
  }

  function parentsText(parents: readonly ParentInfo[]): string {
    return parents.length === 0 ? t('Initial commit') : parents.map((p) => p.short).join(', ');
  }

  function renderTable(): void {
    if (!current) {
      table.replaceChildren();
      return;
    }
    const known = detail?.hash === current.hash ? detail : null;
    const rows = [
      row('hash', t('Full hash'), current.hash),
      row('author', t('Author'), known ? `${known.authorName} <${known.authorEmail}>` : '…'),
      row('date', t('Date'), known ? deps.formatDate(known.committerTime) : '…'),
    ];
    if (known && known.coAuthors.length > 0) {
      rows.push(row('coauthors', t('Co-authors'), known.coAuthors.join(', ')));
    }
    const parents = known ? known.parents : current.parents;
    rows.push(
      row('parents', parents.length > 1 ? t('Parents') : t('Parent'), parentsText(parents)),
      row(
        'refs',
        t('Branches'),
        current.refs.length === 0 ? '—' : current.refs.map((ref) => ref.name).join(', '),
      ),
    );
    table.replaceChildren(...rows);
  }

  function renderMessageArea(): void {
    if (!current) {
      message.replaceChildren(element('p', 'strip-text', t('Select a commit on the map')));
      return;
    }
    const known = detail?.hash === current.hash ? detail : null;
    renderMessage(message, known ? known.message : current.title);
  }

  function renderNotice(): void {
    const unavailable =
      detail?.hash === current?.hash &&
      (detail?.parents.some((parent) => !parent.available) ?? false);
    notice.textContent = error ?? (unavailable ? t('Parent not available on the map') : '');
  }

  function render(): void {
    renderHeader();
    renderMessageArea();
    renderTable();
    renderNotice();
    viewChanges.disabled = current === null;
  }

  render();

  return {
    element: root,
    message,
    grip,
    show(commit) {
      const sameCommit = commit !== null && current?.hash === commit.hash;
      if (!sameCommit) {
        // Another commit starts from the top, without the notices of the previous one.
        message.scrollTop = 0;
        detail = null;
        error = null;
        copied = false;
        clearTimeout(copiedTimer);
      }
      current = commit;
      render();
    },
    setDetail(next) {
      if (!current || next.hash !== current.hash) return;
      detail = next;
      error = null;
      render();
    },
    setError(text) {
      if (!current) return;
      error = text;
      render();
    },
  };
}

export interface ResizeDeps {
  /** The height chosen now. */
  getHeight(): number;
  /** Pixels shared by the map and the strip. */
  getAvailable(): number;
  /** The strip is being dragged to `height`. */
  onChange(height: number): void;
  /** The drag ended, or a key changed the height: `height` is the one to save. */
  onCommit(height: number): void;
}

const KEY_STEP = 16;

/** Drag of the top edge (and the arrow keys of the edge) to change the height of the strip. */
export function attachStripResize(grip: HTMLElement, deps: ResizeDeps): () => void {
  let drag: { startHeight: number; startY: number } | null = null;
  let last = 0;

  const onMove = (event: MouseEvent): void => {
    if (!drag) return;
    last = dragStripHeight({
      startHeight: drag.startHeight,
      startY: drag.startY,
      y: event.clientY,
      available: deps.getAvailable(),
    });
    deps.onChange(last);
  };
  const onUp = (): void => {
    if (!drag) return;
    drag = null;
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
    deps.onCommit(last);
  };
  const onDown = (event: MouseEvent): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    drag = { startHeight: deps.getHeight(), startY: event.clientY };
    last = drag.startHeight;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const height = dragStripHeight({
      startHeight: deps.getHeight(),
      startY: 0,
      y: event.key === 'ArrowUp' ? -KEY_STEP : KEY_STEP,
      available: deps.getAvailable(),
    });
    deps.onChange(height);
    deps.onCommit(height);
  };

  grip.addEventListener('mousedown', onDown);
  grip.addEventListener('keydown', onKey);
  return () => {
    grip.removeEventListener('mousedown', onDown);
    grip.removeEventListener('keydown', onKey);
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  };
}

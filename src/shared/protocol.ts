// Messages between the extension and the webview, with their validators.
// Contract: specs/001-gitmap-branch-map/contracts/webview-protocol.md.
// This module must not import `vscode` or Node modules: it also runs in the webview.
import type {
  ColorKey,
  Commit,
  CommitDetail,
  CommitKind,
  Edge,
  EdgeKind,
  HeadInfo,
  Lane,
  Line,
  LineKind,
  NoDataReason,
  Ref,
  RefKind,
  StripCommit,
  ViewState,
} from './types';

export const PROTOCOL_VERSION = 1;
/** Maximum commits per `snapshot` block (contract). */
export const MAX_COMMITS_PER_BLOCK = 5000;

const MAX_INDEX = 10_000_000;
const MAX_EDGES_PER_BLOCK = MAX_COMMITS_PER_BLOCK * 10;
const MAX_PARENTS = 1000;
const MAX_TEXT = 10_000;
const MAX_PATH = 4096;
const MAX_STRIP_HEIGHT = 10_000;

export type ThemeKind = 'light' | 'dark' | 'hc' | 'hc-light';
export type StatusName = 'loading' | 'ready' | 'updating' | 'nodata';
export type CommandName = 'fit' | 'reset' | 'find' | 'copyHash' | 'openChanges';
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const THEMES: readonly ThemeKind[] = ['light', 'dark', 'hc', 'hc-light'];
const STATUSES: readonly StatusName[] = ['loading', 'ready', 'updating', 'nodata'];
const COMMANDS: readonly CommandName[] = ['fit', 'reset', 'find', 'copyHash', 'openChanges'];
const LOG_LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error'];
const REASONS: readonly NoDataReason[] = [
  'empty',
  'corrupt',
  'missing',
  'gitNotFound',
  'gitTooOld',
  'reftableUnsupported',
  'unsafeDirectory',
];
const LINE_KINDS: readonly LineKind[] = [
  'main',
  'develop',
  'feature',
  'fix',
  'other',
  'head',
  'unnamed',
];
const COLOR_KEYS: readonly ColorKey[] = [
  'blue',
  'green',
  'yellow',
  'red',
  'violet',
  'pink',
  'grey',
];
const REF_KINDS: readonly RefKind[] = ['branch', 'tag', 'head'];

// ---------------------------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------------------------

export interface CommitColumns {
  hash: string[];
  x: number[];
  lane: number[];
  lineId: number[];
  /** 0 commit, 1 merge, 2 revert. */
  kind: number[];
  time: number[];
  subject: string[];
  /** Indexes within the snapshot, or -1 when the parent is not available. */
  parents: number[][];
  /** Index of the real commit a ghost node repeats, or -1. */
  ghostOf: number[];
}

export interface EdgeColumns {
  from: number[];
  to: number[];
  /** 0 first parent, 1 integration. */
  kind: number[];
  /** 0 or 1. */
  ghost: number[];
}

export interface DecodedCommit {
  hash: string;
  short: string;
  x: number;
  lane: number;
  lineId: number;
  kind: CommitKind;
  time: number;
  subject: string;
  parents: number[];
  ghostOf: number;
}

export type ExtensionMessage =
  | {
      type: 'init';
      protocolVersion: number;
      repo: { name: string; path: string };
      theme: ThemeKind;
      reduceMotion: boolean;
      stripHeight: number;
      /** The details of the commit are in the panel (RF-47): the map draws no strip. */
      detailsInPanel: boolean;
      l10n: Record<string, string>;
      state: ViewState | null;
    }
  | {
      type: 'status';
      status: StatusName;
      reason?: NoDataReason;
      detail?: { required?: string; installed?: string };
    }
  | { type: 'snapshot'; seq: number; first: boolean; commits: CommitColumns; edges: EdgeColumns }
  | {
      type: 'snapshotEnd';
      seq: number;
      lines: Line[];
      lanes: Lane[];
      refs: Ref[];
      /** Null when HEAD does not point to a commit. */
      head: HeadInfo | null;
      counts: { branches: number; commits: number };
      recenterOnHead: boolean;
    }
  | { type: 'commitDetail'; hash: string; detail?: CommitDetail; error?: string }
  | { type: 'command'; name: CommandName }
  | { type: 'setReduceMotion'; value: boolean }
  /** Hide or show a branch, from the "Branches" view (RF-40). */
  | { type: 'toggleBranch'; name: string }
  /** Go to the origin of a branch: select and centre its first commit (RF-50). */
  | { type: 'goToBranch'; name: string }
  /** To the view of the panel: the texts it needs (RF-47). */
  | { type: 'detailsInit'; l10n: Record<string, string> }
  /** To the view of the panel: the commit it shows, or none (RF-47). */
  | { type: 'detailsShow'; commit: StripCommit | null }
  | { type: 'ping'; id: string | number };

/** A local branch as the "Branches" view shows it. */
export interface BranchItem {
  name: string;
  /** `#rrggbb`: it ends up inside an icon, so nothing else is accepted. */
  color: string;
}

export type SnapshotMessage = Extract<ExtensionMessage, { type: 'snapshot' }>;
export type SnapshotEndMessage = Extract<ExtensionMessage, { type: 'snapshotEnd' }>;

export type WebviewMessage =
  | { type: 'ready'; protocolVersion: number }
  | { type: 'requestDetail'; hash: string }
  | { type: 'selectCommit'; hash: string | null }
  | { type: 'openChanges'; hash: string }
  | { type: 'copyHash'; hash: string }
  | { type: 'refresh' }
  | { type: 'openGitSettings' }
  | { type: 'setStripHeight'; height: number }
  | { type: 'viewState'; state: ViewState }
  /** The local branches with their colour and which of them are hidden (RF-34, RF-40). */
  | { type: 'branches'; items: BranchItem[]; hidden: string[]; merge: string }
  /** The commit selected in the map, for the view of the panel (RF-47). */
  | { type: 'selection'; commit: StripCommit | null }
  | { type: 'rendered'; ms: number; commits: number }
  | { type: 'log'; level: LogLevel; message: string };

// ---------------------------------------------------------------------------------------------
// Primitive validators: each returns the value or null when it is not valid.
// ---------------------------------------------------------------------------------------------

type Rec = Record<string, unknown>;

function rec(value: unknown): Rec | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Rec)
    : null;
}

function int(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
    ? value
    : null;
}

function num(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    ? value
    : null;
}

function text(value: unknown, max: number, min = 0): string | null {
  return typeof value === 'string' && value.length >= min && value.length <= max ? value : null;
}

const KINDS: readonly CommitKind[] = ['commit', 'merge', 'revert'];

function parseStripCommit(value: unknown): StripCommit | null {
  const o = rec(value);
  if (!o) return null;
  const hashValue = hash(o.hash);
  const short = text(o.short, 64, 1);
  const kind = oneOf(o.kind, KINDS);
  const branch = o.branch === null ? null : text(o.branch, 1024);
  const title = text(o.title, MAX_TEXT);
  const refs = list(o.refs, 1000, (entry) => {
    const ref = rec(entry);
    const name = ref ? text(ref.name, 1024, 1) : null;
    const refKind = ref ? oneOf(ref.kind, ['branch', 'tag'] as const) : null;
    return name === null || refKind === null ? null : { name, kind: refKind };
  });
  const parents = list(o.parents, 100, (entry) => {
    const parent = rec(entry);
    const parentShort = parent ? text(parent.short, 64) : null;
    const available = parent ? bool(parent.available) : null;
    return parentShort === null || available === null ? null : { short: parentShort, available };
  });
  if (
    hashValue === null ||
    short === null ||
    kind === null ||
    (o.branch !== null && branch === null) ||
    title === null ||
    refs === null ||
    parents === null
  ) {
    return null;
  }
  return { hash: hashValue, short, kind, branch, title, refs, parents };
}

const COLOR = /^#[0-9a-fA-F]{6}$/;

function color(value: unknown): string | null {
  return typeof value === 'string' && COLOR.test(value) ? value : null;
}

function bool(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

function list<T>(value: unknown, max: number, item: (entry: unknown) => T | null): T[] | null {
  if (!Array.isArray(value) || value.length > max) return null;
  const out: T[] = [];
  for (const entry of value) {
    const parsed = item(entry);
    if (parsed === null) return null;
    out.push(parsed);
  }
  return out;
}

/** A full commit id: 40 (SHA-1) or 64 (SHA-256) lowercase hexadecimal characters. */
export function isCommitHash(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(value);
}

function hash(value: unknown): string | null {
  return isCommitHash(value) ? value : null;
}

// ---------------------------------------------------------------------------------------------
// View state
// ---------------------------------------------------------------------------------------------

export function validateViewState(value: unknown): ViewState | null {
  const o = rec(value);
  if (!o) return null;
  const repoKey = text(o.repoKey, MAX_PATH, 1);
  const zoom = num(o.zoom, 0.1, 4);
  const panX = num(o.panX, -1e9, 1e9);
  const panY = num(o.panY, -1e9, 1e9);
  const selected = o.selected === null ? null : hash(o.selected);
  const hiddenBranches = list(o.hiddenBranches, 10_000, (entry) => text(entry, 1024));
  const search = text(o.search, 1000);
  if (
    repoKey === null ||
    zoom === null ||
    panX === null ||
    panY === null ||
    (o.selected !== null && selected === null) ||
    hiddenBranches === null ||
    search === null
  ) {
    return null;
  }
  return { repoKey, zoom, panX, panY, selected, hiddenBranches, search };
}

// ---------------------------------------------------------------------------------------------
// Column encoding
// ---------------------------------------------------------------------------------------------

const KIND_TO_CODE: Record<CommitKind, number> = { commit: 0, merge: 1, revert: 2 };
const CODE_TO_KIND: readonly CommitKind[] = ['commit', 'merge', 'revert'];

export function encodeCommits(
  commits: readonly Commit[],
  indexOf: ReadonlyMap<string, number> = new Map(commits.map((commit, i) => [commit.hash, i])),
): CommitColumns {
  const lookup = (target: string | null): number =>
    target === null ? -1 : (indexOf.get(target) ?? -1);
  return {
    hash: commits.map((c) => c.hash),
    x: commits.map((c) => c.x),
    lane: commits.map((c) => c.lane),
    lineId: commits.map((c) => c.lineId),
    kind: commits.map((c) => KIND_TO_CODE[c.kind]),
    time: commits.map((c) => c.committerTime),
    subject: commits.map((c) => c.subject),
    parents: commits.map((c) => c.parents.map((parent) => lookup(parent))),
    ghostOf: commits.map((c) => lookup(c.ghostOf)),
  };
}

export function decodeCommits(columns: CommitColumns): DecodedCommit[] {
  return columns.hash.map((hashValue, i) => ({
    hash: hashValue,
    short: hashValue.slice(0, 7),
    x: columns.x[i] ?? 0,
    lane: columns.lane[i] ?? 0,
    lineId: columns.lineId[i] ?? 0,
    kind: CODE_TO_KIND[columns.kind[i] ?? 0] ?? 'commit',
    time: columns.time[i] ?? 0,
    subject: columns.subject[i] ?? '',
    parents: columns.parents[i] ?? [],
    ghostOf: columns.ghostOf[i] ?? -1,
  }));
}

export function encodeEdges(edges: readonly Edge[]): EdgeColumns {
  return {
    from: edges.map((e) => e.from),
    to: edges.map((e) => e.to),
    kind: edges.map((e) => (e.kind === 'first' ? 0 : 1)),
    ghost: edges.map((e) => (e.ghost ? 1 : 0)),
  };
}

export function decodeEdges(columns: EdgeColumns): Edge[] {
  return columns.from.map((from, i) => ({
    from,
    to: columns.to[i] ?? 0,
    kind: (columns.kind[i] === 0 ? 'first' : 'merge') satisfies EdgeKind,
    ghost: columns.ghost[i] === 1,
  }));
}

// Indexes are relative to the whole snapshot, not to the block, so they can only be checked
// against the real size when the snapshot is complete (`snapshotEnd`); here they are bounded.
function parseCommitColumns(value: unknown): CommitColumns | null {
  const o = rec(value);
  if (!o) return null;
  const columns = {
    hash: list(o.hash, MAX_COMMITS_PER_BLOCK, hash),
    x: list(o.x, MAX_COMMITS_PER_BLOCK, (v) => int(v, 0, MAX_INDEX)),
    lane: list(o.lane, MAX_COMMITS_PER_BLOCK, (v) => int(v, 0, MAX_INDEX)),
    lineId: list(o.lineId, MAX_COMMITS_PER_BLOCK, (v) => int(v, 0, MAX_INDEX)),
    kind: list(o.kind, MAX_COMMITS_PER_BLOCK, (v) => int(v, 0, 2)),
    time: list(o.time, MAX_COMMITS_PER_BLOCK, (v) => int(v, 0, 1e12)),
    subject: list(o.subject, MAX_COMMITS_PER_BLOCK, (v) => text(v, MAX_TEXT)),
    parents: list(o.parents, MAX_COMMITS_PER_BLOCK, (v) =>
      list(v, MAX_PARENTS, (p) => int(p, -1, MAX_INDEX)),
    ),
    ghostOf: list(o.ghostOf, MAX_COMMITS_PER_BLOCK, (v) => int(v, -1, MAX_INDEX)),
  };
  const { hash: hashes, x, lane, lineId, kind, time, subject, parents, ghostOf } = columns;
  if (!hashes || !x || !lane || !lineId || !kind || !time || !subject || !parents || !ghostOf) {
    return null;
  }
  const length = hashes.length;
  for (const column of [x, lane, lineId, kind, time, subject, parents, ghostOf]) {
    if (column.length !== length) return null;
  }
  return { hash: hashes, x, lane, lineId, kind, time, subject, parents, ghostOf };
}

function parseEdgeColumns(value: unknown): EdgeColumns | null {
  const o = rec(value);
  if (!o) return null;
  const from = list(o.from, MAX_EDGES_PER_BLOCK, (v) => int(v, 0, MAX_INDEX));
  const to = list(o.to, MAX_EDGES_PER_BLOCK, (v) => int(v, 0, MAX_INDEX));
  const kind = list(o.kind, MAX_EDGES_PER_BLOCK, (v) => int(v, 0, 1));
  const ghost = list(o.ghost, MAX_EDGES_PER_BLOCK, (v) => int(v, 0, 1));
  if (!from || !to || !kind || !ghost) return null;
  if (to.length !== from.length || kind.length !== from.length || ghost.length !== from.length) {
    return null;
  }
  return { from, to, kind, ghost };
}

// ---------------------------------------------------------------------------------------------
// Webview -> extension
// ---------------------------------------------------------------------------------------------

/** Validates a message received from the webview; returns a clean copy or null. */
export function parseWebviewMessage(raw: unknown): WebviewMessage | null {
  const o = rec(raw);
  if (!o) return null;
  switch (o.type) {
    case 'ready': {
      const protocolVersion = int(o.protocolVersion, 1, 1000);
      return protocolVersion === null ? null : { type: 'ready', protocolVersion };
    }
    case 'requestDetail':
    case 'openChanges':
    case 'copyHash': {
      const value = hash(o.hash);
      return value === null ? null : { type: o.type, hash: value };
    }
    case 'selectCommit': {
      if (o.hash === null) return { type: 'selectCommit', hash: null };
      const value = hash(o.hash);
      return value === null ? null : { type: 'selectCommit', hash: value };
    }
    case 'refresh':
      return { type: 'refresh' };
    case 'openGitSettings':
      return { type: 'openGitSettings' };
    case 'setStripHeight': {
      const height = int(o.height, 1, MAX_STRIP_HEIGHT);
      return height === null ? null : { type: 'setStripHeight', height };
    }
    case 'viewState': {
      const state = validateViewState(o.state);
      return state === null ? null : { type: 'viewState', state };
    }
    case 'branches': {
      const items = list(o.items, 10_000, (entry) => {
        const item = rec(entry);
        const name = item ? text(item.name, 1024, 1) : null;
        const paint = item ? color(item.color) : null;
        return name === null || paint === null ? null : { name, color: paint };
      });
      const hidden = list(o.hidden, 10_000, (entry) => text(entry, 1024, 1));
      const merge = color(o.merge);
      return items === null || hidden === null || merge === null
        ? null
        : { type: 'branches', items, hidden, merge };
    }
    case 'selection': {
      if (o.commit === null) return { type: 'selection', commit: null };
      const commit = parseStripCommit(o.commit);
      return commit === null ? null : { type: 'selection', commit };
    }
    case 'rendered': {
      const ms = num(o.ms, 0, 1e9);
      const commits = int(o.commits, 0, MAX_INDEX);
      return ms === null || commits === null ? null : { type: 'rendered', ms, commits };
    }
    case 'log': {
      const level = oneOf(o.level, LOG_LEVELS);
      const message = text(o.message, 2000);
      return level === null || message === null ? null : { type: 'log', level, message };
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Extension -> webview
// ---------------------------------------------------------------------------------------------

function parseL10n(value: unknown): Record<string, string> | null {
  const o = rec(value);
  if (!o) return null;
  const keys = Object.keys(o);
  if (keys.length > 5000) return null;
  // No prototype, so a key such as "__proto__" is only data.
  const out: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const key of keys) {
    const entry = text(o[key], MAX_TEXT);
    if (entry === null || key.length > 500) return null;
    out[key] = entry;
  }
  return out;
}

function parseLine(value: unknown): Line | null {
  const o = rec(value);
  if (!o) return null;
  const id = int(o.id, 0, MAX_INDEX);
  const branch = o.branch === null ? null : text(o.branch, 1024);
  const kind = oneOf(o.kind, LINE_KINDS);
  const colorKey = oneOf(o.colorKey, COLOR_KEYS);
  const lane = int(o.lane, 0, MAX_INDEX);
  if (
    id === null ||
    (o.branch !== null && branch === null) ||
    !kind ||
    !colorKey ||
    lane === null
  ) {
    return null;
  }
  return { id, branch, kind, colorKey, lane };
}

function parseLane(value: unknown): Lane | null {
  const o = rec(value);
  if (!o) return null;
  const index = int(o.index, 0, MAX_INDEX);
  const own = bool(o.own);
  const label = o.label === null ? null : text(o.label, 1024);
  if (index === null || own === null || (o.label !== null && label === null)) return null;
  return { index, own, label };
}

function parseRef(value: unknown): Ref | null {
  const o = rec(value);
  if (!o) return null;
  const name = text(o.name, 1024);
  const kind = oneOf(o.kind, REF_KINDS);
  const target = hash(o.target);
  const isHead = bool(o.isHead);
  if (name === null || !kind || target === null || isHead === null) return null;
  return { name, kind, target, isHead };
}

function parseHead(value: unknown): HeadInfo | null {
  const o = rec(value);
  if (!o) return null;
  const detached = bool(o.detached);
  const target = hash(o.target);
  if (detached === null || target === null) return null;
  if (o.branch === undefined) return { detached, target };
  const branch = text(o.branch, 1024);
  return branch === null ? null : { detached, branch, target };
}

function parseDetail(value: unknown): CommitDetail | null {
  const o = rec(value);
  if (!o) return null;
  const hashValue = hash(o.hash);
  const authorName = text(o.authorName, 1000);
  const authorEmail = text(o.authorEmail, 1000);
  const committerTime = int(o.committerTime, 0, 1e12);
  const message = text(o.message, 1_000_000);
  const bulletLines = list(o.bulletLines, 10_000, (v) => text(v, MAX_TEXT));
  const coAuthors = list(o.coAuthors, 1000, (v) => text(v, 2000));
  const parents = list(o.parents, MAX_PARENTS, (v) => {
    const p = rec(v);
    const short = p ? text(p.short, 64, 1) : null;
    const available = p ? bool(p.available) : null;
    return short === null || available === null ? null : { short, available };
  });
  if (
    hashValue === null ||
    authorName === null ||
    authorEmail === null ||
    committerTime === null ||
    message === null ||
    !bulletLines ||
    !coAuthors ||
    !parents
  ) {
    return null;
  }
  return {
    hash: hashValue,
    authorName,
    authorEmail,
    committerTime,
    message,
    bulletLines,
    coAuthors,
    parents,
  };
}

/** Validates a message received from the extension; returns a clean copy or null. */
export function parseExtensionMessage(raw: unknown): ExtensionMessage | null {
  const o = rec(raw);
  if (!o) return null;
  switch (o.type) {
    case 'init': {
      const protocolVersion = int(o.protocolVersion, 1, 1000);
      const repo = rec(o.repo);
      const name = repo ? text(repo.name, 1024) : null;
      const path = repo ? text(repo.path, MAX_PATH) : null;
      const theme = oneOf(o.theme, THEMES);
      const reduceMotion = bool(o.reduceMotion);
      const stripHeight = int(o.stripHeight, 1, MAX_STRIP_HEIGHT);
      const detailsInPanel = o.detailsInPanel === undefined ? false : bool(o.detailsInPanel);
      const l10n = parseL10n(o.l10n);
      const state = o.state === null || o.state === undefined ? null : validateViewState(o.state);
      if (
        protocolVersion === null ||
        name === null ||
        path === null ||
        !theme ||
        reduceMotion === null ||
        stripHeight === null ||
        detailsInPanel === null ||
        !l10n ||
        (o.state !== null && o.state !== undefined && state === null)
      ) {
        return null;
      }
      return {
        type: 'init',
        protocolVersion,
        repo: { name, path },
        theme,
        reduceMotion,
        stripHeight,
        detailsInPanel,
        l10n,
        state,
      };
    }
    case 'status': {
      const status = oneOf(o.status, STATUSES);
      if (!status) return null;
      const message: ExtensionMessage = { type: 'status', status };
      if (o.reason !== undefined) {
        const reason = oneOf(o.reason, REASONS);
        if (!reason) return null;
        message.reason = reason;
      }
      if (o.detail !== undefined) {
        const detail = rec(o.detail);
        if (!detail) return null;
        const parsed: { required?: string; installed?: string } = {};
        if (detail.required !== undefined) {
          const required = text(detail.required, 100);
          if (required === null) return null;
          parsed.required = required;
        }
        if (detail.installed !== undefined) {
          const installed = text(detail.installed, 100);
          if (installed === null) return null;
          parsed.installed = installed;
        }
        message.detail = parsed;
      }
      return message;
    }
    case 'snapshot': {
      const seq = int(o.seq, 0, MAX_INDEX);
      const first = bool(o.first);
      const commits = parseCommitColumns(o.commits);
      const edges = parseEdgeColumns(o.edges);
      if (seq === null || first === null || !commits || !edges) return null;
      return { type: 'snapshot', seq, first, commits, edges };
    }
    case 'snapshotEnd': {
      const seq = int(o.seq, 0, MAX_INDEX);
      const lines = list(o.lines, 1_000_000, parseLine);
      const lanes = list(o.lanes, 1_000_000, parseLane);
      const refs = list(o.refs, 1_000_000, parseRef);
      const head = o.head === null ? null : parseHead(o.head);
      const counts = rec(o.counts);
      const branches = counts ? int(counts.branches, 0, MAX_INDEX) : null;
      const commitCount = counts ? int(counts.commits, 0, MAX_INDEX) : null;
      const recenterOnHead = bool(o.recenterOnHead);
      if (
        seq === null ||
        !lines ||
        !lanes ||
        !refs ||
        (o.head !== null && !head) ||
        branches === null ||
        commitCount === null ||
        recenterOnHead === null
      ) {
        return null;
      }
      return {
        type: 'snapshotEnd',
        seq,
        lines,
        lanes,
        refs,
        head,
        counts: { branches, commits: commitCount },
        recenterOnHead,
      };
    }
    case 'commitDetail': {
      const hashValue = hash(o.hash);
      if (hashValue === null) return null;
      if (o.detail !== undefined) {
        const detail = parseDetail(o.detail);
        return detail ? { type: 'commitDetail', hash: hashValue, detail } : null;
      }
      const error = text(o.error, 2000);
      return error === null ? null : { type: 'commitDetail', hash: hashValue, error };
    }
    case 'command': {
      const name = oneOf(o.name, COMMANDS);
      return name ? { type: 'command', name } : null;
    }
    case 'setReduceMotion': {
      const value = bool(o.value);
      return value === null ? null : { type: 'setReduceMotion', value };
    }
    case 'detailsInit': {
      const l10n = parseL10n(o.l10n);
      return l10n ? { type: 'detailsInit', l10n } : null;
    }
    case 'detailsShow': {
      if (o.commit === null) return { type: 'detailsShow', commit: null };
      const commit = parseStripCommit(o.commit);
      return commit === null ? null : { type: 'detailsShow', commit };
    }
    case 'goToBranch': {
      const name = text(o.name, 1024, 1);
      return name === null ? null : { type: 'goToBranch', name };
    }
    case 'toggleBranch': {
      const name = text(o.name, 1024, 1);
      return name === null ? null : { type: 'toggleBranch', name };
    }
    case 'ping': {
      const id = typeof o.id === 'string' ? text(o.id, 100) : num(o.id, -1e15, 1e15);
      return id === null ? null : { type: 'ping', id };
    }
    default:
      return null;
  }
}

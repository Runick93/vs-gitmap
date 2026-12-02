// Shared types. Canonical definitions: specs/001-gitmap-branch-map/data-model.md.
// This module must not import `vscode` or Node modules.

export type NoDataReason =
  | 'empty'
  | 'corrupt'
  | 'missing'
  | 'gitNotFound'
  | 'gitTooOld'
  | 'reftableUnsupported'
  | 'unsafeDirectory';

export type MapStatus = 'loading' | 'ready' | 'updating' | 'nodata';

/** Repo.source: `added` ones live in globalState and can be removed (FR-007). */
export type RepoSource = 'workspace' | 'added';
/** Repo.gitDirKind: `.git` is a directory, or a file in worktrees and submodules (FR-004). */
export type GitDirKind = 'dir' | 'file';
/** Repo.refFormat: `reftable` needs git 2.45 or later (FR-006). */
export type RefFormat = 'files' | 'reftable';

export interface Repo {
  /** Absolute path of the root folder, as chosen. */
  path: string;
  /** Identity key (FR-005): realpath, no trailing slash, lower case on Windows and macOS. */
  key: string;
  /** Folder name; not unique. */
  name: string;
  source: RepoSource;
  gitDirKind: GitDirKind;
  refFormat: RefFormat;
}

export type CommitKind = 'commit' | 'merge' | 'revert';

export interface Commit {
  /** 40 or 64 hexadecimal characters. */
  hash: string;
  /** First 7 characters of the hash. */
  short: string;
  /** 0 for the initial commit, 2 or more for merges. */
  parents: string[];
  /** Committer date in seconds; basis of "most recent commit" (FR-023). */
  committerTime: number;
  subject: string;
  kind: CommitKind;
  /** Topological rank; 0 is the oldest. Parents always have a smaller `x`. */
  x: number;
  lane: number;
  lineId: number;
  /** On the `develop` lane, the real commit this ghost node repeats (FR-015). */
  ghostOf: string | null;
}

/** What the strip shows of the commit selected in the map, from what the map already knows. */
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

export interface ParentInfo {
  short: string;
  /** False when the parent is not part of the map. */
  available: boolean;
}

/** A commit as read from `git log`, before the layout gives it a position. */
export interface RawCommit {
  hash: string;
  /** First 7 characters of the hash. */
  short: string;
  parents: string[];
  /** Committer date, in seconds. */
  committerTime: number;
  subject: string;
  /** Hash of the tree of files of the commit, to infer squash merges (RF-53). */
  tree?: string;
  kind: CommitKind;
}

export interface CommitDetail {
  hash: string;
  authorName: string;
  authorEmail: string;
  committerTime: number;
  /** Full message (subject and body). */
  message: string;
  /** Body lines starting with `- ` or `* `. */
  bulletLines: string[];
  /** `Name <email>` of each `Co-authored-by:` line. */
  coAuthors: string[];
  parents: ParentInfo[];
}

export type RefKind = 'branch' | 'tag' | 'head';

export interface Ref {
  name: string;
  kind: RefKind;
  /** Commit hash; annotated tags are resolved to their commit. */
  target: string;
  isHead: boolean;
}

export interface HeadInfo {
  detached: boolean;
  branch?: string;
  target: string;
}

export type EdgeKind = 'first' | 'merge';

export interface Edge {
  /** Index of the child commit in the snapshot. */
  from: number;
  /** Index of the parent commit in the snapshot. */
  to: number;
  kind: EdgeKind;
  /** True for the green line of the repeated `develop` node. */
  ghost: boolean;
}

export type LineKind = 'main' | 'develop' | 'feature' | 'fix' | 'other' | 'head' | 'unnamed';
export type ColorKey = 'blue' | 'green' | 'yellow' | 'red' | 'violet' | 'pink' | 'grey';

export interface Line {
  id: number;
  /** Null for merged segments without a branch. */
  branch: string | null;
  kind: LineKind;
  colorKey: ColorKey;
  lane: number;
}

export interface Lane {
  index: number;
  /** True for main, master, develop, the priority branch and a detached HEAD. */
  own: boolean;
  /** Name at the end of the lane; only on own lanes. */
  label: string | null;
}

export type FileStatus = 'A' | 'M' | 'D' | 'R';

export interface ChangedFile {
  path: string;
  /** Only for renames. */
  oldPath: string | null;
  status: FileStatus;
  /** Blob ids to read each side with `git cat-file blob`; null where the side does not exist. */
  oldOid: string | null;
  newOid: string | null;
  /** Binary files are dropped from the list (FR-030). */
  binary: boolean;
}

export interface Snapshot {
  /** Ordered by `x`. */
  commits: Commit[];
  edges: Edge[];
  lines: Line[];
  lanes: Lane[];
  refs: Ref[];
  /** Null when HEAD does not point to a commit. */
  head: HeadInfo | null;
  counts: { branches: number; commits: number };
  /** Always false: there is no fixed limit (FR-013). */
  truncated: false;
}

/** State persisted by the webview (setState and the panel serializer). */
export interface ViewState {
  repoKey: string;
  zoom: number;
  panX: number;
  panY: number;
  selected: string | null;
  hiddenBranches: string[];
  search: string;
}

/**
 * What the extension returns from `activate()` when running under the test harness
 * (`ExtensionMode.Test`), so integration tests can wait for map messages.
 */
export interface GitMapTestApi {
  onMessage(listener: (event: TestMessageEvent) => void): { dispose(): void };
  /** The list of the "Repositories" view. */
  getRepositories(): Promise<RepoEntry[]>;
  /** Closes every map, empties the list of added repositories and forgets the saved height of the strip (isolates the tests). */
  resetState(): Promise<void>;
  /** Hands the map of `repoKey` a message as if its webview had sent it. */
  postFromWebview(repoKey: string, message: unknown): Promise<void>;
  /** What each row of the "Repositories" view shows: name, tooltip (the full path) and kind. */
  getRepositoryItems(): Promise<Array<{ label: string; tooltip: string; contextValue: string }>>;
  /** The keys of the maps that are open. */
  getOpenMaps(): string[];
  /** Does what VS Code does for a map tab it brings back after a restart, with its saved state. */
  restoreMap(state: unknown): Promise<void>;
  /** What the "Commit changes" view shows now, and waits for a load in progress to end. */
  getChanges(): Promise<ChangesSnapshot>;
  /** Runs what a click on a file of "Commit changes" runs. */
  openChangedFile(path: string): Promise<void>;
  /** The branches the "Branches" view lists for the map in use. */
  getBranches(): { name: string; hidden: boolean }[];
  /** What the "Commit details" tab of the panel shows. */
  getDetails(): { hash: string | null; title: string | null; detailed: boolean };
  /** Picks the parent number `index` of a merge, as the selector does. */
  pickParentIndex(index: number): Promise<void>;
}

/** The state of the "Commit changes" view (FR-027 to FR-030). */
export interface ChangesSnapshot {
  status: 'empty' | 'loading' | 'ready' | 'error' | 'gone';
  /** Full hash of the commit that is shown, if any. */
  hash: string | null;
  /** Text under the title: the subject and the short hash. */
  description: string;
  /** What the view says above the list, if anything. */
  message: string | null;
  /** The parent the files are compared with; -1 for an initial commit. */
  parentIndex: number;
  parents: Array<{ short: string; subject: string }>;
  files: Array<{ path: string; oldPath: string | null; status: FileStatus }>;
}

/** What the list of repositories knows about each entry (no Git state). */
export type RepoEntry = Pick<Repo, 'path' | 'key' | 'name' | 'source'>;

/** Result of `gitmap.openFolder`, so a caller (and the tests) can tell what happened. */
export type OpenFolderResult =
  | { outcome: 'opened' | 'focused'; key: string }
  | { outcome: 'rejected'; reason: 'notFound' | 'notFolder' | 'notRepository' }
  | { outcome: 'cancelled' };

export interface TestMessageEvent {
  repoKey: string;
  direction: 'toWebview' | 'fromWebview';
  message: unknown;
}

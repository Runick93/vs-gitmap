// The only module that starts `git` (constitution principles I and III).
// Contract: specs/001-gitmap-branch-map/contracts/git-commands.md.
import { spawn as nodeSpawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import type { Readable } from 'node:stream';
import type { NoDataReason } from '../shared/types';

export type SpawnFn = typeof nodeSpawn;

/** Closed list of read-only subcommands. Anything else is rejected before spawning. */
export const ALLOWED_SUBCOMMANDS: readonly string[] = [
  'rev-parse',
  'symbolic-ref',
  'for-each-ref',
  'log',
  'show',
  'diff-tree',
  'cat-file',
];

/** Fixed prefix of every invocation. Never touches `safe.directory` nor writes configuration. */
export const HARDENING_PREFIX: readonly string[] = [
  '--no-pager',
  '--no-optional-locks',
  '-c',
  'core.fsmonitor=false',
  '-c',
  'core.quotepath=off',
  '-c',
  'log.showSignature=false',
  '-c',
  'gc.auto=0',
  '-c',
  'maintenance.auto=false',
  '-c',
  'color.ui=never',
];

/** Timeout of point reads (`show`, `diff-tree`, `cat-file`); history streams have none. */
export const POINT_READ_TIMEOUT_MS = 30_000;

const FORBIDDEN_EXACT = new Set(['--ext-diff', '--textconv']);
const FORBIDDEN_PREFIXES = [
  '--output',
  '--upload-pack',
  '--receive-pack',
  '--exec-path',
  '--open-files-in-pager',
  '--git-dir',
  '--work-tree',
];
const MAX_STDERR = 64 * 1024;

export type GitErrorKind = 'rejected' | 'spawn' | 'exit' | 'timeout' | 'aborted';

export class GitError extends Error {
  constructor(
    readonly kind: GitErrorKind,
    message: string,
    readonly options: {
      exitCode?: number | null;
      stderr?: string;
      reason?: NoDataReason | null;
    } = {},
  ) {
    super(message);
    this.name = 'GitError';
  }

  get exitCode(): number | null | undefined {
    return this.options.exitCode;
  }

  get stderr(): string {
    return this.options.stderr ?? '';
  }

  /** The "No Data" reason this failure translates to, if any (FR-006 to FR-008). */
  get reason(): NoDataReason | null {
    return this.options.reason ?? null;
  }
}

/** Validates the arguments against the closed list and prepends the hardening prefix. */
export function buildGitArgs(args: readonly string[]): string[] {
  const [subcommand, ...rest] = args;
  if (subcommand === undefined) throw new GitError('rejected', 'git: no subcommand');
  if (subcommand === '--version') {
    if (rest.length > 0) throw new GitError('rejected', 'git: --version takes no arguments');
    return ['--version'];
  }
  if (!ALLOWED_SUBCOMMANDS.includes(subcommand)) {
    throw new GitError('rejected', `git: subcommand not allowed: ${JSON.stringify(subcommand)}`);
  }
  for (const arg of rest) {
    if (
      typeof arg !== 'string' ||
      arg.includes('\0') ||
      arg.includes('safe.directory') ||
      FORBIDDEN_EXACT.has(arg) ||
      FORBIDDEN_PREFIXES.some((prefix) => arg.startsWith(prefix))
    ) {
      throw new GitError('rejected', `git: argument not allowed for ${subcommand}`);
    }
  }
  return [...HARDENING_PREFIX, subcommand, ...rest];
}

/** Environment of every invocation: no locks, no prompts, no pager, no external diff. */
export function buildGitEnv(base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  delete env.GIT_EXTERNAL_DIFF;
  env.GIT_OPTIONAL_LOCKS = '0';
  env.GIT_TERMINAL_PROMPT = '0';
  env.GIT_PAGER = 'cat';
  return env;
}

/** Translates the `stderr` of a failed `git` into a "No Data" reason (or null if unknown). */
export function classifyGitFailure(stderr: string): NoDataReason | null {
  if (/dubious ownership/i.test(stderr)) return 'unsafeDirectory';
  if (/unknown repository extension/i.test(stderr)) {
    return /refstorage/i.test(stderr) ? 'reftableUnsupported' : 'corrupt';
  }
  // A repository with no commits: HEAD points to a branch that does not exist yet.
  if (/ambiguous argument 'HEAD'|bad revision 'HEAD'|does not have any commits yet/i.test(stderr)) {
    return 'empty';
  }
  if (/not a git repository/i.test(stderr)) return 'corrupt';
  if (
    /bad object|loose object|corrupt|unable to read|missing (blob|tree|commit)|packfile|inflate|bad tree|bad signature/i.test(
      stderr,
    )
  ) {
    return 'corrupt';
  }
  return null;
}

export interface RunGitOptions {
  /** Repository folder. */
  cwd: string;
  /** Executable; defaults to `git` from the PATH. */
  gitPath?: string;
  spawn?: SpawnFn;
  env?: NodeJS.ProcessEnv;
  exists?: (path: string) => boolean;
  signal?: AbortSignal;
  /** Point-read timeout; `null` disables it. Defaults to 30 s. */
  timeoutMs?: number | null;
}

export interface GitResult {
  stdout: Buffer;
  stderr: string;
}

export interface GitProcess {
  stdout: Readable;
  /** Resolves when git exits with 0; rejects with a GitError otherwise. */
  done: Promise<void>;
  stderr(): string;
  cancel(): void;
}

function launch(
  args: readonly string[],
  options: RunGitOptions,
  timeoutMs: number | null,
): GitProcess {
  const gitArgs = buildGitArgs(args);
  const spawn = options.spawn ?? nodeSpawn;
  const exists = options.exists ?? existsSync;
  const env = buildGitEnv(options.env ?? process.env);

  const child: ChildProcess = spawn(options.gitPath ?? 'git', gitArgs, {
    cwd: options.cwd,
    env,
    shell: false,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderr = '';
  child.stderr?.on('data', (chunk: Buffer | string) => {
    if (stderr.length < MAX_STDERR) stderr += chunk.toString();
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  let settled = false;
  let resolveDone!: () => void;
  let rejectDone!: (error: GitError) => void;
  const done = new Promise<void>((resolve, reject) => {
    resolveDone = resolve;
    rejectDone = reject;
  });
  // Callers may never await `done` (for example after cancelling); avoid unhandled rejections.
  done.catch(() => undefined);

  const finish = (error?: GitError): void => {
    if (settled) return;
    settled = true;
    if (timer) clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
    if (error) rejectDone(error);
    else resolveDone();
  };

  const abort = (error: GitError): void => {
    if (settled) return;
    child.kill();
    finish(error);
  };

  const onAbort = (): void => abort(new GitError('aborted', 'git: cancelled', { stderr }));

  if (options.signal) {
    if (options.signal.aborted) queueMicrotask(onAbort);
    else options.signal.addEventListener('abort', onAbort, { once: true });
  }
  if (timeoutMs !== null) {
    timer = setTimeout(
      () => abort(new GitError('timeout', `git: timed out after ${timeoutMs} ms`, { stderr })),
      timeoutMs,
    );
  }

  child.on('error', (error: NodeJS.ErrnoException) => {
    const reason: NoDataReason = exists(options.cwd) ? 'gitNotFound' : 'missing';
    finish(
      new GitError('spawn', `git: could not start (${error.code ?? error.message})`, {
        stderr,
        reason: error.code === 'ENOENT' || error.code === 'EACCES' ? reason : null,
      }),
    );
  });

  child.on('close', (code: number | null) => {
    if (code === 0) {
      finish();
      return;
    }
    finish(
      new GitError('exit', `git: exited with code ${code}`, {
        exitCode: code,
        stderr,
        reason: classifyGitFailure(stderr),
      }),
    );
  });

  return {
    stdout: child.stdout as Readable,
    done,
    stderr: () => stderr,
    cancel: () => abort(new GitError('aborted', 'git: cancelled', { stderr })),
  };
}

/** Streaming read with no timeout (history); the caller cancels it when the map closes. */
export function spawnGit(args: readonly string[], options: RunGitOptions): GitProcess {
  return launch(args, options, null);
}

/** Point read: collects stdout, with a 30 s timeout unless told otherwise. */
export async function runGit(args: readonly string[], options: RunGitOptions): Promise<GitResult> {
  const timeoutMs = options.timeoutMs === undefined ? POINT_READ_TIMEOUT_MS : options.timeoutMs;
  const git = launch(args, options, timeoutMs);
  const chunks: Buffer[] = [];
  git.stdout.on('data', (chunk: Buffer | string) => {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  });
  await git.done;
  return { stdout: Buffer.concat(chunks), stderr: git.stderr() };
}

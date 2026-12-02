// Contract: specs/001-gitmap-branch-map/contracts/git-commands.md (constitution principles I and III).
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ALLOWED_SUBCOMMANDS,
  GitError,
  HARDENING_PREFIX,
  POINT_READ_TIMEOUT_MS,
  buildGitArgs,
  buildGitEnv,
  classifyGitFailure,
  runGit,
  spawnGit,
  type SpawnFn,
} from '../../../src/git/runner';

interface FakeOptions {
  stdout?: string | Buffer;
  stderr?: string;
  exitCode?: number;
  hang?: boolean;
  spawnError?: NodeJS.ErrnoException;
}

interface SpawnCall {
  command: string;
  args: string[];
  options: Record<string, unknown>;
}

function fakeSpawn(options: FakeOptions = {}) {
  const calls: SpawnCall[] = [];
  const kill = vi.fn();
  const spawn = ((command: string, args: string[], spawnOptions: Record<string, unknown>) => {
    calls.push({ command, args: [...args], options: spawnOptions });
    const child = new EventEmitter() as EventEmitter & Record<string, unknown>;
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    child.stdout = stdout;
    child.stderr = stderr;
    child.kill = kill;
    queueMicrotask(() => {
      if (options.spawnError) {
        child.emit('error', options.spawnError);
        return;
      }
      if (options.hang) return;
      if (options.stdout !== undefined) stdout.write(options.stdout);
      stdout.end();
      if (options.stderr) stderr.write(options.stderr);
      stderr.end();
      setImmediate(() => child.emit('close', options.exitCode ?? 0, null));
    });
    return child;
  }) as unknown as SpawnFn;
  return { spawn, calls, kill };
}

const ENV = { PATH: '/usr/bin' } as NodeJS.ProcessEnv;

afterEach(() => {
  vi.useRealTimers();
});

describe('closed list of subcommands (git-commands.md)', () => {
  it('matches the table of the contract exactly', () => {
    expect([...ALLOWED_SUBCOMMANDS].sort()).toEqual(
      ['cat-file', 'diff-tree', 'for-each-ref', 'log', 'rev-parse', 'show', 'symbolic-ref'].sort(),
    );
  });

  it.each(['rev-parse', 'symbolic-ref', 'for-each-ref', 'log', 'show', 'diff-tree', 'cat-file'])(
    'accepts %s',
    (subcommand) => {
      expect(() => buildGitArgs([subcommand, 'x'])).not.toThrow();
    },
  );

  it.each([
    'commit',
    'config',
    'fetch',
    'pull',
    'push',
    'checkout',
    'switch',
    'reset',
    'clean',
    'gc',
    'add',
    'rm',
    'update-ref',
    'update-index',
    'hash-object',
    'worktree',
    'submodule',
    'remote',
    'branch',
    'tag',
    'status',
    'init',
    'clone',
    'apply',
    'am',
    'stash',
    'restore',
    'prune',
    'repack',
    'maintenance',
    '',
    'LOG',
    'log ',
    'log;rm',
  ])('rejects %j without spawning', (subcommand) => {
    expect(() => buildGitArgs([subcommand])).toThrow(GitError);
  });

  it('rejects an empty argument list', () => {
    expect(() => buildGitArgs([])).toThrow(GitError);
  });

  it.each([
    ['-c', 'core.hooksPath=/x', 'log'],
    ['-C', '/other', 'log'],
    ['--git-dir=/x', 'log'],
    ['--exec-path=/x', 'log'],
    ['--work-tree=/x', 'log'],
  ])('rejects global options before the subcommand: %j', (...args) => {
    expect(() => buildGitArgs(args)).toThrow(GitError);
  });

  it.each([
    ['log', '--output=/tmp/x'],
    ['diff-tree', '--output', '/tmp/x'],
    ['log', '--ext-diff'],
    ['diff-tree', '--ext-diff'],
    ['log', '--textconv'],
    ['show', '-c', 'safe.directory=*'],
    ['rev-parse', 'safe.directory'],
    ['log', '--upload-pack=x'],
  ])('rejects dangerous arguments: %j', (...args) => {
    expect(() => buildGitArgs(args)).toThrow(GitError);
  });

  it('allows the rev-parse queries of the contract, which look like global options', () => {
    expect(() =>
      buildGitArgs(['rev-parse', '--show-toplevel', '--git-dir', '--git-common-dir']),
    ).not.toThrow();
    expect(() => buildGitArgs(['rev-parse', '--show-ref-format'])).not.toThrow();
  });

  it('allows git --version on its own', () => {
    expect(buildGitArgs(['--version'])).toEqual(['--version']);
    expect(() => buildGitArgs(['--version', 'log'])).toThrow(GitError);
  });
});

describe('hardening prefix and environment', () => {
  it('prefixes every invocation with the fixed hardening flags', () => {
    const args = buildGitArgs(['log', '--topo-order']);
    expect(args.slice(0, HARDENING_PREFIX.length)).toEqual([...HARDENING_PREFIX]);
    expect(args.slice(HARDENING_PREFIX.length)).toEqual(['log', '--topo-order']);
  });

  it('contains the flags required by the contract', () => {
    const joined = HARDENING_PREFIX.join(' ');
    for (const expected of [
      '--no-pager',
      '--no-optional-locks',
      '-c core.fsmonitor=false',
      '-c core.quotepath=off',
      '-c log.showSignature=false',
      '-c gc.auto=0',
      '-c maintenance.auto=false',
      '-c color.ui=never',
    ]) {
      expect(joined).toContain(expected);
    }
  });

  it('never touches safe.directory nor writes configuration', () => {
    const joined = HARDENING_PREFIX.join(' ');
    expect(joined).not.toContain('safe.directory');
    expect(joined).not.toContain('--global');
    expect(joined).not.toContain('--add');
  });

  it('forces the read-only environment and drops external diff', () => {
    const env = buildGitEnv({
      PATH: '/usr/bin',
      GIT_OPTIONAL_LOCKS: '1',
      GIT_TERMINAL_PROMPT: '1',
      GIT_PAGER: 'less',
      GIT_EXTERNAL_DIFF: '/evil',
    });
    expect(env.GIT_OPTIONAL_LOCKS).toBe('0');
    expect(env.GIT_TERMINAL_PROMPT).toBe('0');
    expect(env.GIT_PAGER).toBe('cat');
    expect(env).not.toHaveProperty('GIT_EXTERNAL_DIFF');
    expect(env.PATH).toBe('/usr/bin');
  });

  it('does not mutate the environment it receives', () => {
    const base = { GIT_EXTERNAL_DIFF: '/evil', GIT_OPTIONAL_LOCKS: '1' } as NodeJS.ProcessEnv;
    buildGitEnv(base);
    expect(base.GIT_EXTERNAL_DIFF).toBe('/evil');
    expect(base.GIT_OPTIONAL_LOCKS).toBe('1');
  });
});

describe('runGit', () => {
  it('spawns without a shell, with prefix, environment and cwd', async () => {
    const { spawn, calls } = fakeSpawn({ stdout: 'abc\n' });
    const result = await runGit(['rev-parse', 'HEAD'], {
      cwd: '/repo',
      gitPath: '/usr/bin/git',
      spawn,
      env: ENV,
    });
    expect(result.stdout.toString()).toBe('abc\n');
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.command).toBe('/usr/bin/git');
    expect(call.args.slice(-2)).toEqual(['rev-parse', 'HEAD']);
    expect(call.args.slice(0, HARDENING_PREFIX.length)).toEqual([...HARDENING_PREFIX]);
    expect(call.options.shell).toBe(false);
    expect(call.options.cwd).toBe('/repo');
    expect((call.options.env as NodeJS.ProcessEnv).GIT_OPTIONAL_LOCKS).toBe('0');
    expect((call.options.env as NodeJS.ProcessEnv).GIT_PAGER).toBe('cat');
  });

  it('defaults to the git on the PATH', async () => {
    const { spawn, calls } = fakeSpawn();
    await runGit(['--version'], { cwd: '/repo', spawn, env: ENV });
    expect(calls[0]!.command).toBe('git');
    expect(calls[0]!.args).toEqual(['--version']);
  });

  it('never spawns a rejected subcommand', async () => {
    const { spawn, calls } = fakeSpawn();
    await expect(
      runGit(['commit', '-m', 'x'], { cwd: '/repo', spawn, env: ENV }),
    ).rejects.toBeInstanceOf(GitError);
    expect(calls).toHaveLength(0);
  });

  it('turns a non-zero exit code into a GitError with stderr', async () => {
    const { spawn } = fakeSpawn({ exitCode: 128, stderr: 'fatal: not a git repository\n' });
    const error = await runGit(['log'], { cwd: '/repo', spawn, env: ENV }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).kind).toBe('exit');
    expect((error as GitError).exitCode).toBe(128);
    expect((error as GitError).stderr).toContain('not a git repository');
    expect((error as GitError).reason).toBe('corrupt');
  });

  it('reports a missing executable as gitNotFound', async () => {
    const spawnError = Object.assign(new Error('spawn git ENOENT'), { code: 'ENOENT' });
    const { spawn } = fakeSpawn({ spawnError });
    const error = await runGit(['--version'], {
      cwd: '/repo',
      spawn,
      env: ENV,
      exists: () => true,
    }).catch((e: unknown) => e);
    expect((error as GitError).kind).toBe('spawn');
    expect((error as GitError).reason).toBe('gitNotFound');
  });

  it('reports a missing folder as missing', async () => {
    const spawnError = Object.assign(new Error('spawn git ENOENT'), { code: 'ENOENT' });
    const { spawn } = fakeSpawn({ spawnError });
    const error = await runGit(['log'], {
      cwd: '/gone',
      spawn,
      env: ENV,
      exists: () => false,
    }).catch((e: unknown) => e);
    expect((error as GitError).reason).toBe('missing');
  });

  it('kills the process and fails after the 30 s point-read timeout', async () => {
    vi.useFakeTimers();
    const { spawn, kill } = fakeSpawn({ hang: true });
    const pending = runGit(['show', '-s', 'abc'], { cwd: '/repo', spawn, env: ENV }).catch(
      (e: unknown) => e,
    );
    await vi.advanceTimersByTimeAsync(POINT_READ_TIMEOUT_MS - 1);
    expect(kill).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    const error = await pending;
    expect(POINT_READ_TIMEOUT_MS).toBe(30_000);
    expect(kill).toHaveBeenCalled();
    expect((error as GitError).kind).toBe('timeout');
  });

  it('cancels with an AbortSignal', async () => {
    const { spawn, kill } = fakeSpawn({ hang: true });
    const controller = new AbortController();
    const pending = runGit(['log'], {
      cwd: '/repo',
      spawn,
      env: ENV,
      signal: controller.signal,
      timeoutMs: null,
    }).catch((e: unknown) => e);
    controller.abort();
    const error = await pending;
    expect(kill).toHaveBeenCalled();
    expect((error as GitError).kind).toBe('aborted');
  });
});

describe('spawnGit (streaming, no timeout)', () => {
  it('streams stdout and resolves when the process closes', async () => {
    const { spawn, calls } = fakeSpawn({ stdout: 'a\u0000b\u0000' });
    const process = spawnGit(['log', '-z'], { cwd: '/repo', spawn, env: ENV });
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdout) chunks.push(chunk as Buffer);
    await process.done;
    expect(Buffer.concat(chunks).toString()).toBe('a\u0000b\u0000');
    expect(calls[0]!.options.shell).toBe(false);
    expect(calls[0]!.args.slice(0, HARDENING_PREFIX.length)).toEqual([...HARDENING_PREFIX]);
  });

  it('rejects `done` with the translated reason on failure', async () => {
    const { spawn } = fakeSpawn({ exitCode: 128, stderr: 'fatal: detected dubious ownership\n' });
    const process = spawnGit(['log'], { cwd: '/repo', spawn, env: ENV });
    process.stdout.resume();
    const error = await process.done.catch((e: unknown) => e);
    expect((error as GitError).reason).toBe('unsafeDirectory');
  });

  it('cancel() kills the process', async () => {
    const { spawn, kill } = fakeSpawn({ hang: true });
    const process = spawnGit(['log'], { cwd: '/repo', spawn, env: ENV });
    const done = process.done.catch((e: unknown) => e);
    process.cancel();
    const error = await done;
    expect(kill).toHaveBeenCalled();
    expect((error as GitError).kind).toBe('aborted');
  });
});

describe('classifyGitFailure (translation to NoData reasons)', () => {
  it.each([
    ['fatal: detected dubious ownership in repository at /x', 'unsafeDirectory'],
    ['fatal: unknown repository extension found:\n\trefstorage', 'reftableUnsupported'],
    ['fatal: unknown repository extensions found:\n\trefstorage', 'reftableUnsupported'],
    ['fatal: not a git repository (or any of the parent directories): .git', 'corrupt'],
    ['error: object file .git/objects/ab/cd is empty\nfatal: loose object is corrupt', 'corrupt'],
    ['fatal: bad object HEAD', 'corrupt'],
    // Captured from git 2.46 on the `corrupt` and `empty` fixtures.
    ['fatal: bad object main', 'corrupt'],
    [
      "fatal: ambiguous argument 'HEAD': unknown revision or path not in the working tree.\nUse '--' to separate paths from revisions",
      'empty',
    ],
    ["fatal: your current branch 'main' does not have any commits yet", 'empty'],
    ['fatal: something unrelated', null],
    ['', null],
  ])('%j -> %s', (stderr, reason) => {
    expect(classifyGitFailure(stderr)).toBe(reason);
  });
});

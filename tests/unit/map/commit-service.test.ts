// State of a map when it opens (FR-006), with a scripted git and with real repositories.
import { afterEach, describe, expect, it } from 'vitest';
import { GitError, classifyGitFailure, type GitResult } from '../../../src/git/runner';
import { checkRepository } from '../../../src/map/commit-service';
import { corrupt, empty, linear } from '../../fixtures/scenarios';
import { disposeAllFixtures } from '../../fixtures/builder';

type Script = Record<string, string | GitError>;

function scripted(script: Script, calls: string[] = []) {
  return async (args: readonly string[]): Promise<GitResult> => {
    const key = args.join(' ');
    calls.push(key);
    const entry = Object.entries(script).find(([pattern]) => key.startsWith(pattern))?.[1];
    if (entry === undefined) throw new Error(`unscripted git call: ${key}`);
    if (entry instanceof GitError) throw entry;
    return { stdout: Buffer.from(entry), stderr: '' };
  };
}

function failure(stderr: string): GitError {
  return new GitError('exit', 'failed', {
    exitCode: 128,
    stderr,
    reason: classifyGitFailure(stderr),
  });
}

const LAYOUT = '/r\n.git\n.git\n';
const base: Script = {
  '--version': 'git version 2.46.1\n',
  'rev-parse --show-toplevel': LAYOUT,
  'rev-parse --show-ref-format': 'files\n',
  'log -1': 'abc\n',
};

const here = { cwd: '/r', gitPath: 'git', folderExists: () => true };

describe('checkRepository with a scripted git', () => {
  it('is ready for a readable repository with commits', async () => {
    const result = await checkRepository({ ...here, run: scripted(base) });
    expect(result).toMatchObject({ status: 'ready', refFormat: 'files' });
  });

  it('reports reftable when git says so (2.45 or later)', async () => {
    const run = scripted({ ...base, 'rev-parse --show-ref-format': 'reftable\n' });
    expect(await checkRepository({ ...here, run })).toMatchObject({ refFormat: 'reftable' });
  });

  it('does not ask for the ref format before git 2.45', async () => {
    const calls: string[] = [];
    const run = scripted({ ...base, '--version': 'git version 2.40.0\n' }, calls);
    await checkRepository({ ...here, run });
    expect(calls.some((c) => c.includes('--show-ref-format'))).toBe(false);
  });

  it('reports a deleted folder without running git (AC-15)', async () => {
    const calls: string[] = [];
    const result = await checkRepository({
      ...here,
      folderExists: () => false,
      run: scripted(base, calls),
    });
    expect(result).toEqual({ status: 'nodata', reason: 'missing' });
    expect(calls).toEqual([]);
  });

  it('reports git not found (AC-09)', async () => {
    const run = scripted({
      ...base,
      '--version': new GitError('spawn', 'could not start', { reason: 'gitNotFound' }),
    });
    expect(await checkRepository({ ...here, run })).toEqual({
      status: 'nodata',
      reason: 'gitNotFound',
    });
  });

  it('reports an unparseable version as git not found', async () => {
    const run = scripted({ ...base, '--version': 'not git at all' });
    expect(await checkRepository({ ...here, run })).toEqual({
      status: 'nodata',
      reason: 'gitNotFound',
    });
  });

  it('reports the required and installed versions of an old git (AC-71)', async () => {
    const run = scripted({ ...base, '--version': 'git version 2.20.1\n' });
    expect(await checkRepository({ ...here, run })).toEqual({
      status: 'nodata',
      reason: 'gitTooOld',
      detail: { required: '2.30', installed: '2.20.1' },
    });
  });

  it('reports a repository git cannot open', async () => {
    const run = scripted({
      ...base,
      'rev-parse --show-toplevel': failure('fatal: detected dubious ownership in repository'),
    });
    expect(await checkRepository({ ...here, run })).toEqual({
      status: 'nodata',
      reason: 'unsafeDirectory',
    });
  });

  it('reports reftable on a git that does not support it', async () => {
    const run = scripted({
      ...base,
      'rev-parse --show-toplevel': failure(
        'fatal: unknown repository extension found:\n\trefstorage',
      ),
    });
    expect(await checkRepository({ ...here, run })).toEqual({
      status: 'nodata',
      reason: 'reftableUnsupported',
    });
  });

  it('is "empty" when HEAD does not resolve and there are no branches (AC-07)', async () => {
    const run = scripted({
      ...base,
      'log -1': failure("fatal: ambiguous argument 'HEAD': unknown revision"),
      'for-each-ref': '',
    });
    expect(await checkRepository({ ...here, run })).toEqual({ status: 'nodata', reason: 'empty' });
  });

  it('is ready when HEAD is unborn but other branches have commits', async () => {
    const run = scripted({
      ...base,
      'log -1': failure("fatal: ambiguous argument 'HEAD': unknown revision"),
      'for-each-ref': 'refs/heads/other\n',
    });
    expect(await checkRepository({ ...here, run })).toMatchObject({ status: 'ready' });
  });

  it('never throws, whatever git does', async () => {
    const run = async (): Promise<GitResult> => {
      throw 'weird';
    };
    expect(await checkRepository({ ...here, run })).toEqual({
      status: 'nodata',
      reason: 'corrupt',
    });
  });
});

describe('checkRepository with real repositories', () => {
  afterEach(disposeAllFixtures);

  it('is ready for a repository with commits', async () => {
    const repo = await linear(3);
    expect(await checkRepository({ cwd: repo.dir, gitPath: 'git' })).toMatchObject({
      status: 'ready',
    });
  });

  it('is "empty" for a repository without commits (AC-07)', async () => {
    const repo = await empty();
    expect(await checkRepository({ cwd: repo.dir, gitPath: 'git' })).toEqual({
      status: 'nodata',
      reason: 'empty',
    });
  });

  it('is "corrupt" for a repository without objects (AC-08)', async () => {
    const repo = await corrupt();
    expect(await checkRepository({ cwd: repo.dir, gitPath: 'git' })).toEqual({
      status: 'nodata',
      reason: 'corrupt',
    });
  });

  it('is "gitNotFound" for a git that does not exist (AC-09)', async () => {
    const repo = await linear(2);
    const result = await checkRepository({ cwd: repo.dir, gitPath: '/no/such/git' });
    expect(result).toEqual({ status: 'nodata', reason: 'gitNotFound' });
  });
});

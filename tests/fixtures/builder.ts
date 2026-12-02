// Builds test repositories with `git fast-import` in a temporary folder outside the project.
// Used by unit, integration and performance tests. Must not import `vscode`.
import { execFile, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface Person {
  name: string;
  email: string;
}

export const DEFAULT_PERSON: Person = { name: 'Ada Lovelace', email: 'ada@example.com' };
export const BASE_TIME = 1_700_000_000;

/** `path -> content`; `null` deletes the path. */
export type FileChanges = Record<string, string | Buffer | null>;

export interface CommitSpec {
  /** Unique name of the commit inside the spec. */
  mark: string;
  /** Full ref the commit is created on, for example `refs/heads/main`. */
  ref: string;
  message: string | Buffer;
  /** Committer and author date, in seconds. */
  time: number;
  /**
   * Parent marks. The first one is the first parent. Omitted: the previous commit of the same
   * ref (none for the first commit of a ref).
   */
  parents?: string[];
  files?: FileChanges;
  author?: Person;
  committer?: Person;
}

export interface TagSpec {
  name: string;
  /** Mark of the tagged commit. */
  target: string;
  /** Annotated tag with a message; otherwise a lightweight tag. */
  message?: string;
  time?: number;
}

export type HeadSpec = { branch: string } | { detached: string };

export interface RepoSpec {
  commits: CommitSpec[];
  tags?: TagSpec[];
  /** Extra refs pointing to a mark, for example `refs/remotes/origin/feature`. */
  refs?: Record<string, string>;
  /** Defaults to the branch of the first commit. */
  head?: HeadSpec;
  /** Refs (full names) to delete after the import, for example the ones that only served to merge. */
  deleteRefs?: string[];
  /** Deletes every ref under this prefix after the import, in one call (large repositories). */
  deleteRefPrefix?: string;
  /** Target folder of the repository; defaults to a new temporary folder. */
  dir?: string;
}

export class FixtureRepo {
  constructor(
    /** Repository folder (the working tree). */
    readonly dir: string,
    /** Folder to remove on dispose. */
    readonly root: string,
    private readonly marks: ReadonlyMap<string, string>,
  ) {}

  /** Full hash of a commit by its mark. */
  sha(mark: string): string {
    const value = this.marks.get(mark);
    if (!value) throw new Error(`unknown mark: ${mark}`);
    return value;
  }

  get marksMap(): ReadonlyMap<string, string> {
    return this.marks;
  }

  git(...args: string[]): Promise<string> {
    return runGit(this.dir, args);
  }

  async dispose(): Promise<void> {
    live.delete(this);
    // `fs.promises.rm`, not `rmSync`: inside the Electron of VS Code the synchronous one fails
    // with EPERM on Windows temporary folders.
    await rm(this.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

const live = new Set<FixtureRepo>();

/** Removes every repository created and not disposed yet. */
export async function disposeAllFixtures(): Promise<void> {
  for (const repo of [...live]) await repo.dispose();
}

const IDENTITY = [
  '-c',
  `user.name=${DEFAULT_PERSON.name}`,
  '-c',
  `user.email=${DEFAULT_PERSON.email}`,
  '-c',
  'commit.gpgsign=false',
  '-c',
  'core.autocrlf=false',
  '-c',
  'protocol.file.allow=always',
];

export async function runGit(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', [...IDENTITY, ...args], {
    cwd,
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
  return stdout;
}

function pipeToGit(cwd: string, args: string[], input: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', [...IDENTITY, ...args], { cwd, stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`git ${args[0]} failed (${code}): ${stderr}`)),
    );
    child.stdin.end(input);
  });
}

export function newRoot(prefix = 'gitmap-fixture-'): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

function dataBlock(content: string | Buffer): Buffer[] {
  const bytes = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
  return [Buffer.from(`data ${bytes.length}\n`), bytes, Buffer.from('\n')];
}

function personLine(kind: string, person: Person, time: number): Buffer {
  return Buffer.from(`${kind} ${person.name} <${person.email}> ${time} +0000\n`);
}

function branchOf(ref: string): string | null {
  return ref.startsWith('refs/heads/') ? ref.slice('refs/heads/'.length) : null;
}

/** Builds the `git fast-import` stream of a spec. Marks are numbered from 1. */
export function buildStream(spec: RepoSpec): { stream: Buffer; markIds: Map<string, number> } {
  const markIds = new Map<string, number>();
  const parts: Buffer[] = [];
  const tipOfRef = new Map<string, string>();

  for (const commit of spec.commits) {
    if (markIds.has(commit.mark)) throw new Error(`duplicate mark: ${commit.mark}`);
    markIds.set(commit.mark, markIds.size + 1);
  }
  let nextMark = markIds.size + 1;

  for (const commit of spec.commits) {
    const id = markIds.get(commit.mark) as number;
    const previous = tipOfRef.get(commit.ref);
    const parents = commit.parents ?? (previous ? [previous] : []);
    parts.push(Buffer.from(`commit ${commit.ref}\nmark :${id}\n`));
    parts.push(personLine('author', commit.author ?? DEFAULT_PERSON, commit.time));
    parts.push(personLine('committer', commit.committer ?? DEFAULT_PERSON, commit.time));
    parts.push(...dataBlock(commit.message));
    const [first, ...others] = parents;
    if (first !== undefined) {
      const firstId = markIds.get(first);
      if (firstId === undefined) throw new Error(`unknown parent mark: ${first}`);
      parts.push(Buffer.from(`from :${firstId}\n`));
    }
    for (const other of others) {
      const otherId = markIds.get(other);
      if (otherId === undefined) throw new Error(`unknown parent mark: ${other}`);
      parts.push(Buffer.from(`merge :${otherId}\n`));
    }
    for (const [path, content] of Object.entries(commit.files ?? {})) {
      if (content === null) {
        parts.push(Buffer.from(`D ${path}\n`));
      } else {
        parts.push(Buffer.from(`M 100644 inline ${path}\n`), ...dataBlock(content));
      }
    }
    parts.push(Buffer.from('\n'));
    tipOfRef.set(commit.ref, commit.mark);
  }

  for (const [ref, mark] of Object.entries(spec.refs ?? {})) {
    const id = markIds.get(mark);
    if (id === undefined) throw new Error(`unknown mark for ref ${ref}: ${mark}`);
    parts.push(Buffer.from(`reset ${ref}\nfrom :${id}\n\n`));
  }

  for (const tag of spec.tags ?? []) {
    const id = markIds.get(tag.target);
    if (id === undefined) throw new Error(`unknown mark for tag ${tag.name}: ${tag.target}`);
    if (tag.message === undefined) {
      parts.push(Buffer.from(`reset refs/tags/${tag.name}\nfrom :${id}\n\n`));
    } else {
      parts.push(Buffer.from(`tag ${tag.name}\nmark :${nextMark++}\nfrom :${id}\n`));
      parts.push(personLine('tagger', DEFAULT_PERSON, tag.time ?? BASE_TIME));
      parts.push(...dataBlock(tag.message));
    }
  }

  return { stream: Buffer.concat(parts), markIds };
}

function importStream(dir: string, stream: Buffer, marksFile: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'git',
      ['fast-import', '--quiet', '--force', `--export-marks=${marksFile}`],
      { cwd: dir, stdio: ['pipe', 'ignore', 'pipe'] },
    );
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`git fast-import failed (${code}): ${stderr}`)),
    );
    child.stdin.on('error', () => undefined);
    child.stdin.end(stream);
  });
}

function readMarks(marksFile: string, markIds: Map<string, number>): Map<string, string> {
  const byId = new Map<number, string>();
  for (const line of readFileSync(marksFile, 'utf8').split('\n')) {
    const match = /^:(\d+) ([0-9a-f]+)$/.exec(line);
    if (match) byId.set(Number(match[1]), match[2] as string);
  }
  const result = new Map<string, string>();
  for (const [mark, id] of markIds) {
    const sha = byId.get(id);
    if (sha) result.set(mark, sha);
  }
  return result;
}

/** Creates an empty repository (`git init`), with no commits. */
export async function initEmptyRepo(dir?: string): Promise<FixtureRepo> {
  const root = dir ? dir : newRoot();
  const repoDir = dir ? dir : join(root, 'repo');
  mkdirSync(repoDir, { recursive: true });
  await runGit(repoDir, ['init', '-q', '-b', 'main']);
  const repo = new FixtureRepo(repoDir, dir ? dir : root, new Map());
  live.add(repo);
  return repo;
}

/** Creates a repository from a spec, with the working tree checked out at HEAD. */
export async function buildRepo(spec: RepoSpec): Promise<FixtureRepo> {
  const repo = await initEmptyRepo(spec.dir);
  if (spec.commits.length === 0) return repo;

  const { stream, markIds } = buildStream(spec);
  const marksFile = join(repo.root, '.fixture-marks');
  await importStream(repo.dir, stream, marksFile);
  const marks = readMarks(marksFile, markIds);
  await rm(marksFile, { force: true });

  for (const ref of spec.deleteRefs ?? []) await repo.git('update-ref', '-d', ref);
  if (spec.deleteRefPrefix) {
    const names = (await repo.git('for-each-ref', '--format=%(refname)', spec.deleteRefPrefix))
      .split('\n')
      .filter(Boolean);
    if (names.length > 0) {
      await pipeToGit(
        repo.dir,
        ['update-ref', '--stdin'],
        names.map((n) => `delete ${n}\n`).join(''),
      );
    }
  }

  const head: HeadSpec = spec.head ?? {
    branch: branchOf(spec.commits[0]?.ref ?? '') ?? 'main',
  };
  if ('branch' in head) {
    await repo.git('symbolic-ref', 'HEAD', `refs/heads/${head.branch}`);
  } else {
    const sha = marks.get(head.detached);
    if (!sha) throw new Error(`unknown mark for HEAD: ${head.detached}`);
    await repo.git('update-ref', '--no-deref', 'HEAD', sha);
  }
  await repo.git('reset', '-q', '--hard', 'HEAD');

  const built = new FixtureRepo(repo.dir, repo.root, marks);
  live.delete(repo);
  live.add(built);
  return built;
}

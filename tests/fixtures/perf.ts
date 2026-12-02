// Generator of large repositories for the performance tests (AC-44 to AC-46): a `main` that
// receives releases, a `develop` integrated by Pull Request merges, and short feature branches,
// some of them in parallel. Deterministic for a given seed.
import { BASE_TIME, buildRepo, type CommitSpec, type FixtureRepo, type RepoSpec } from './builder';

export interface PerfOptions {
  /** Exact number of commits to generate. */
  commits: number;
  seed?: number;
  /** One feature branch in this many keeps its ref (the others are deleted after the import). */
  keepEvery?: number;
  dir?: string;
}

/** Small deterministic PRNG (mulberry32). */
function prng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function perfSpec(options: PerfOptions): RepoSpec {
  const { commits: total, seed = 1, keepEvery = 25 } = options;
  if (total < 2) throw new Error('at least 2 commits are needed');
  const random = prng(seed);
  const commits: CommitSpec[] = [];
  let n = 0;
  const next = (): number => ++n;
  const add = (spec: Omit<CommitSpec, 'time'>): string => {
    commits.push({ ...spec, time: BASE_TIME + commits.length * 600 });
    return spec.mark;
  };
  const file = (i: number): Record<string, string> => ({ [`src/m${i % 40}.txt`]: `v${i}\n` });

  let mainTip = add({
    mark: 'p0',
    ref: 'refs/heads/main',
    message: 'initial commit',
    files: { 'README.md': '# perf\n' },
  });
  let devTip = add({
    mark: 'p1',
    ref: 'refs/heads/develop',
    message: 'start develop',
    parents: [mainTip],
    files: file(1),
  });
  let remaining = total - 2;
  let feature = 0;
  let cycle = 0;

  const runFeature = (base: string, size: number): { ref: string; tip: string; id: number } => {
    const id = ++feature;
    const keep = id % keepEvery === 0;
    const ref = keep ? `refs/heads/feature/f${id}` : `refs/gitmap-fixture/f${id}`;
    let tip = base;
    for (let i = 0; i < size; i++) {
      const i2 = next();
      tip = add({
        mark: `p${commits.length}`,
        ref,
        message: `feature f${id}: step ${i + 1}`,
        parents: i === 0 ? [base] : undefined,
        files: file(i2),
      });
    }
    return { ref, tip, id };
  };

  const merge = (id: number, tip: string): void => {
    devTip = add({
      mark: `p${commits.length}`,
      ref: 'refs/heads/develop',
      message: `Merge pull request #${id} from user/feature/f${id}`,
      parents: [devTip, tip],
      files: {},
    });
  };

  while (remaining > 0) {
    cycle++;
    if (cycle % 20 === 0 && remaining >= 1) {
      mainTip = add({
        mark: `p${commits.length}`,
        ref: 'refs/heads/main',
        message: "Merge branch 'develop'",
        parents: [mainTip, devTip],
        files: {},
      });
      remaining -= 1;
      continue;
    }
    if (remaining < 3) {
      // Not enough room for a feature and its merge: plain commits on develop.
      add({
        mark: `p${commits.length}`,
        ref: 'refs/heads/develop',
        message: 'chore: small change',
        files: file(next()),
      });
      remaining -= 1;
      continue;
    }
    const parallel = random() < 0.3 && remaining >= 8;
    const sizeA = Math.min(2 + Math.floor(random() * 5), remaining - 2);
    const base = devTip;
    const a = runFeature(base, sizeA);
    remaining -= sizeA;
    let b: { ref: string; tip: string; id: number } | null = null;
    if (parallel) {
      const sizeB = Math.min(2 + Math.floor(random() * 4), remaining - 3);
      if (sizeB >= 1) {
        b = runFeature(base, sizeB);
        remaining -= sizeB;
      }
    }
    merge(a.id, a.tip);
    remaining -= 1;
    if (b) {
      merge(b.id, b.tip);
      remaining -= 1;
    }
  }

  return {
    commits,
    head: { branch: 'develop' },
    deleteRefPrefix: 'refs/gitmap-fixture/',
    dir: options.dir,
  };
}

export async function buildPerfRepo(options: PerfOptions): Promise<FixtureRepo> {
  return buildRepo(perfSpec(options));
}

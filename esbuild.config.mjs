// Three build targets (plan.md): extension (Node, `vscode` external), worker (worker_threads)
// and webview (browser IIFE + styles.css). `--tests` compiles integration and perf tests for
// @vscode/test-cli; `--production` minifies and drops source maps; `--watch` rebuilds on change.
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import * as esbuild from 'esbuild';

const args = new Set(process.argv.slice(2));
const production = args.has('--production');
const watch = args.has('--watch');
const tests = args.has('--tests');

const common = {
  bundle: true,
  sourcemap: !production,
  minify: production,
  logLevel: 'info',
  legalComments: 'none',
};

const targets = [
  {
    ...common,
    entryPoints: ['src/extension.ts'],
    outfile: 'dist/extension.js',
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['vscode'],
  },
  {
    ...common,
    entryPoints: { worker: 'src/graph/worker.ts' },
    outdir: 'dist',
    platform: 'node',
    format: 'cjs',
    target: 'node20',
  },
  {
    ...common,
    entryPoints: ['src/webview/main.ts', 'src/webview/styles.css'],
    outdir: 'dist/webview',
    platform: 'browser',
    format: 'iife',
    target: 'chrome120',
  },
];

function findTests(dir) {
  if (!existsSync(dir)) return [];
  const found = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) found.push(...findTests(full));
    else if (name.endsWith('.test.ts')) found.push(full);
  }
  return found;
}

function testTarget() {
  const entryPoints = Object.fromEntries(
    [...findTests('tests/integration'), ...findTests('tests/perf')].map((file) => [
      relative('tests', file).replace(/\.ts$/, '').replaceAll('\\', '/'),
      file,
    ]),
  );
  return {
    ...common,
    sourcemap: true,
    minify: false,
    entryPoints,
    outdir: 'out/tests',
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['vscode'],
  };
}

// The worker does not exist until the history phase (US1/US2): skip it until then. Remove this
// exception when `src/graph/worker.ts` is created, so that a missing entry point fails the build.
const NOT_YET = new Set(['src/graph/worker.ts']);

function available(target) {
  const list = Array.isArray(target.entryPoints)
    ? target.entryPoints
    : Object.values(target.entryPoints);
  if (list.length > 0 && list.every((entry) => NOT_YET.has(entry) && !existsSync(entry))) {
    console.warn(`skipping entry point not created yet: ${list.join(', ')}`);
    return null;
  }
  return target;
}

const selected = (tests ? [testTarget()] : targets).map(available).filter(Boolean);
const contexts = await Promise.all(selected.map((options) => esbuild.context(options)));

if (watch) {
  await Promise.all(contexts.map((context) => context.watch()));
} else {
  await Promise.all(contexts.map((context) => context.rebuild()));
  await Promise.all(contexts.map((context) => context.dispose()));
}

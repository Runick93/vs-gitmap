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
    entryPoints: ['src/webview/main.ts', 'src/webview/details.ts', 'src/webview/styles.css'],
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
    [...findTests('tests/integration'), ...findTests('tests/perf')]
      .filter((file) => !file.includes('webview-fps'))
      .map((file) => [relative('tests', file).replace(/\.ts$/, '').replaceAll('\\', '/'), file]),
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

// A test target without tests (an empty `entryPoints`) is skipped; a missing entry point of the
// product fails the build.
const selected = (tests ? [testTarget()] : targets).filter(
  (target) => Object.keys(target.entryPoints).length > 0,
);
const contexts = await Promise.all(selected.map((options) => esbuild.context(options)));

if (watch) {
  await Promise.all(contexts.map((context) => context.watch()));
} else {
  await Promise.all(contexts.map((context) => context.rebuild()));
  await Promise.all(contexts.map((context) => context.dispose()));
}

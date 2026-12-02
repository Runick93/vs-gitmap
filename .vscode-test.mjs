import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@vscode/test-cli';

// A fresh user data folder per run: VS Code restores the windows of the previous run from it,
// and several windows would then run the same tests at once.
const userDataDir = mkdtempSync(join(tmpdir(), 'gitmap-userdata-'));

// The instance starts with a multi-root workspace of one empty folder, so tests can add
// repositories to it without VS Code reloading the window (it does when a window with a single
// folder gets a second one) and without restarting the extension host.
const emptyFolder = mkdtempSync(join(tmpdir(), 'gitmap-workspace-'));
const workspaceFolder = join(emptyFolder, 'gitmap.code-workspace');
writeFileSync(workspaceFolder, JSON.stringify({ folders: [{ path: emptyFolder }] }));

// The extension declares no support for Restricted Mode (untrustedWorkspaces.supported: false),
// so workspace trust is disabled only for the test instance. Each configuration gets its own
// array because the CLI appends the workspace folder to it.
const launchArgs = () => [
  '--disable-extensions',
  '--disable-workspace-trust',
  `--user-data-dir=${userDataDir}`,
];

export default defineConfig([
  {
    label: 'integration',
    version: 'stable',
    files: 'out/tests/integration/**/*.test.js',
    workspaceFolder,
    launchArgs: launchArgs(),
    mocha: { ui: 'tdd', timeout: 30000 },
  },
  {
    label: 'integration-min',
    version: '1.90.0',
    files: 'out/tests/integration/**/*.test.js',
    workspaceFolder,
    launchArgs: launchArgs(),
    mocha: { ui: 'tdd', timeout: 30000 },
  },
  {
    label: 'perf',
    version: 'stable',
    files: ['out/tests/perf/open-5000.test.js', 'out/tests/perf/diff-5000-lines.test.js'],
    workspaceFolder,
    launchArgs: launchArgs(),
    mocha: { ui: 'tdd', timeout: 600000 },
  },
]);

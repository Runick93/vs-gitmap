import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@vscode/test-cli';

// The extension declares no support for Restricted Mode (untrustedWorkspaces.supported: false),
// so workspace trust is disabled only for the test instance.
const launchArgs = ['--disable-extensions', '--disable-workspace-trust'];

// The instance starts with an empty workspace folder, so tests can add repositories after it
// without restarting the extension host (which happens only when the first folder changes).
const workspaceFolder = mkdtempSync(join(tmpdir(), 'gitmap-workspace-'));

export default defineConfig([
  {
    label: 'integration',
    version: 'stable',
    files: 'out/tests/integration/**/*.test.js',
    workspaceFolder,
    launchArgs,
    mocha: { ui: 'tdd', timeout: 30000 },
  },
  {
    label: 'integration-min',
    version: '1.90.0',
    files: 'out/tests/integration/**/*.test.js',
    workspaceFolder,
    launchArgs,
    mocha: { ui: 'tdd', timeout: 30000 },
  },
  {
    label: 'perf',
    version: 'stable',
    files: ['out/tests/perf/open-5000.test.js', 'out/tests/perf/diff-5000-lines.test.js'],
    workspaceFolder,
    launchArgs,
    mocha: { ui: 'tdd', timeout: 600000 },
  },
]);

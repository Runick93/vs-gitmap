// Base configuration plus the API restrictions of the constitution (principles I to IV) and of
// AGENTS.md "Reglas de código derivadas del plan":
//   - no file writes in `src/` (read-only, principle I);
//   - `child_process` only in `src/git/` (principle III);
//   - no network and no telemetry in `src/` (principle II);
//   - no `vscode` and no Node modules in the pure layers (`src/shared`, `src/graph`,
//     `src/git/parse`, `src/webview`), with `src/graph/worker.ts` allowed `worker_threads`.
// `no-restricted-*` rules replace each other between configuration blocks, so each block below
// states the complete set for its files.
import { builtinModules } from 'node:module';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const WRITE_NAMES =
  '(writeFile|writeFileSync|appendFile|appendFileSync|mkdir|mkdirSync|mkdtemp|mkdtempSync|rm|rmSync|rmdir|rmdirSync|unlink|unlinkSync|rename|renameSync|copyFile|copyFileSync|cp|cpSync|truncate|truncateSync|ftruncate|ftruncateSync|chmod|chmodSync|chown|chownSync|symlink|symlinkSync|link|linkSync|utimes|utimesSync|createWriteStream|write|writeSync|writev|writevSync|delete|createDirectory)';
const WRITE_IMPORTS = [
  'writeFile',
  'writeFileSync',
  'appendFile',
  'appendFileSync',
  'mkdir',
  'mkdirSync',
  'mkdtemp',
  'mkdtempSync',
  'rm',
  'rmSync',
  'rmdir',
  'rmdirSync',
  'unlink',
  'unlinkSync',
  'rename',
  'renameSync',
  'copyFile',
  'copyFileSync',
  'cp',
  'cpSync',
  'truncate',
  'truncateSync',
  'ftruncate',
  'ftruncateSync',
  'chmod',
  'chmodSync',
  'chown',
  'chownSync',
  'symlink',
  'symlinkSync',
  'link',
  'linkSync',
  'utimes',
  'utimesSync',
  'createWriteStream',
  'write',
  'writeSync',
  'writev',
  'writevSync',
];
const FS_MODULES = ['fs', 'node:fs', 'fs/promises', 'node:fs/promises'];
const NETWORK_MODULES = 'http|https|http2|net|dgram|tls|dns|inspector';
const NETWORK_GLOBALS = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'];

const nodeModulesRegex = (allowed) => {
  const names = [...new Set(builtinModules.map((name) => name.replace(/^node:/, '')))]
    .filter((name) => !allowed.includes(name))
    .map((name) => name.replaceAll('/', '\\/'));
  const prefixed = allowed.length > 0 ? `node:(?!(${allowed.join('|')})(\\/|$))` : 'node:';
  return `^(${prefixed}|(${names.join('|')})(\\/|$))`;
};

/** The restrictions that apply to a group of files in `src/`. */
function restrictions({ childProcess = false, pure = false, allowNode = [] } = {}) {
  const patterns = [
    {
      regex: `^(node:)?(${NETWORK_MODULES})(\\/|$)`,
      message: 'No network or telemetry: the extension is local and offline (principle II).',
    },
  ];
  if (!childProcess) {
    patterns.push({
      regex: '^(node:)?child_process$',
      message: 'child_process is only used from src/git/runner.ts (principle III).',
    });
  }
  if (pure) {
    patterns.push({
      regex: nodeModulesRegex(allowNode),
      message: 'This layer is pure: it imports no Node modules (AGENTS.md).',
    });
  }
  const paths = FS_MODULES.map((name) => ({
    name,
    importNames: WRITE_IMPORTS,
    message: 'The extension never writes to the file system (principle I).',
  }));
  if (pure) {
    paths.push({ name: 'vscode', message: 'This layer does not import vscode (AGENTS.md).' });
  }
  const writeMessage = 'The extension never writes to the file system (principle I).';
  return {
    'no-restricted-imports': ['error', { paths, patterns }],
    'no-restricted-globals': [
      'error',
      ...NETWORK_GLOBALS.map((name) => ({
        name,
        message: 'No network or telemetry: the extension is local and offline (principle II).',
      })),
    ],
    'no-restricted-syntax': [
      'error',
      {
        selector: `MemberExpression[object.type='Identifier'][object.name=/^(fs|fsp|promises)$/][property.name=/^${WRITE_NAMES}$/]`,
        message: writeMessage,
      },
      {
        selector: `MemberExpression[object.type='MemberExpression'][object.property.name=/^(fs|promises)$/][property.name=/^${WRITE_NAMES}$/]`,
        message: writeMessage,
      },
      {
        selector: `MemberExpression[object.name=/^(globalThis|window|self)$/][property.name=/^(${NETWORK_GLOBALS.join('|')})$/]`,
        message: 'No network or telemetry: the extension is local and offline (principle II).',
      },
      {
        selector: "MemberExpression[property.name='sendBeacon']",
        message: 'No network or telemetry: the extension is local and offline (principle II).',
      },
    ],
  };
}

export default tseslint.config(
  {
    ignores: [
      'dist/',
      'out/',
      'node_modules/',
      '.vscode-test/',
      'coverage/',
      'test-results/',
      'playwright-report/',
      'tests/perf/harness/.generated/',
      '.claude/',
      '.specify/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.mjs'],
    languageOptions: {
      globals: { console: 'readonly', process: 'readonly' },
    },
  },
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  { files: ['src/**/*.ts'], rules: restrictions() },
  { files: ['src/git/**/*.ts'], rules: restrictions({ childProcess: true }) },
  {
    files: [
      'src/shared/**/*.ts',
      'src/graph/**/*.ts',
      'src/git/parse/**/*.ts',
      'src/webview/**/*.ts',
    ],
    rules: restrictions({ pure: true }),
  },
  {
    files: ['src/graph/worker.ts'],
    rules: restrictions({ pure: true, allowNode: ['worker_threads'] }),
  },
);

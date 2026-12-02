// The lint rules that keep the extension read-only, local and layered (constitution principles I,
// II and IV; AGENTS.md "Reglas de código"): no file writes in `src/`, `child_process` only in
// `src/git/`, no `vscode` or Node in the pure layers, and no network or telemetry anywhere.
// Each rule is run on a sample file placed in the folder where it applies.
import { join } from 'node:path';
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..', '..');
let eslint: ESLint;

beforeAll(() => {
  eslint = new ESLint({ cwd: root, overrideConfigFile: join(root, 'eslint.config.mjs') });
});

/** The errors (not warnings) that the configuration reports for `code` written at `file`. */
async function errors(code: string, file: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(root, file) });
  return (result?.messages ?? [])
    .filter((message) => message.severity === 2)
    .map((message) => `${message.ruleId ?? 'parse'}: ${message.message}`);
}

const forbidden = async (code: string, file: string): Promise<void> => {
  expect(await errors(code, file)).not.toEqual([]);
};
const allowed = async (code: string, file: string): Promise<void> => {
  expect(await errors(code, file)).toEqual([]);
};

describe('no writes to the file system in src/ (principle I)', () => {
  it.each([
    [
      'a named import of writeFileSync',
      "import { writeFileSync } from 'node:fs';\nwriteFileSync('a', 'b');\n",
    ],
    [
      'writeFile of fs/promises',
      "import { writeFile } from 'node:fs/promises';\nvoid writeFile('a', 'b');\n",
    ],
    [
      'fs.writeFileSync through a namespace',
      "import * as fs from 'node:fs';\nfs.writeFileSync('a', 'b');\n",
    ],
    ['fs.promises.rm', "import * as fs from 'node:fs';\nvoid fs.promises.rm('a');\n"],
    ['mkdirSync', "import { mkdirSync } from 'node:fs';\nmkdirSync('a');\n"],
    [
      'createWriteStream',
      "import { createWriteStream } from 'node:fs';\ncreateWriteStream('a');\n",
    ],
    ['appendFile', "import { appendFile } from 'node:fs/promises';\nvoid appendFile('a', 'b');\n"],
    ['rename', "import { renameSync } from 'node:fs';\nrenameSync('a', 'b');\n"],
    [
      'vscode.workspace.fs.writeFile',
      "import * as vscode from 'vscode';\nvoid vscode.workspace.fs.writeFile(vscode.Uri.file('a'), new Uint8Array());\n",
    ],
    [
      'vscode.workspace.fs.delete',
      "import * as vscode from 'vscode';\nvoid vscode.workspace.fs.delete(vscode.Uri.file('a'));\n",
    ],
  ])('rejects %s', async (_name, code) => {
    await forbidden(code, 'src/map/sample.ts');
  });

  it('allows reading', async () => {
    await allowed(
      "import { existsSync, readFileSync } from 'node:fs';\nexport const a = existsSync('a') ? readFileSync('a', 'utf8') : '';\n",
      'src/map/sample.ts',
    );
  });

  it('does not apply to the tests, which build repositories', async () => {
    await allowed(
      "import { writeFileSync } from 'node:fs';\nwriteFileSync('a', 'b');\n",
      'tests/fixtures/sample.ts',
    );
  });
});

describe('child_process only in src/git/ (principle III)', () => {
  const code = "import { spawn } from 'node:child_process';\nspawn('git');\n";

  it.each(['src/map/sample.ts', 'src/graph/sample.ts', 'src/views/sample.ts', 'src/extension.ts'])(
    'rejects it in %s',
    async (file) => {
      await forbidden(code, file);
    },
  );

  it('rejects the bare module name too', async () => {
    await forbidden("import { exec } from 'child_process';\nexec('git');\n", 'src/map/sample.ts');
  });

  it('allows it in src/git/', async () => {
    await allowed(code, 'src/git/sample.ts');
  });
});

describe('the pure layers do not import vscode (AGENTS.md)', () => {
  const code = "import * as vscode from 'vscode';\nexport const a = vscode.env.language;\n";

  it.each([
    'src/shared/sample.ts',
    'src/graph/sample.ts',
    'src/git/parse/sample.ts',
    'src/webview/sample.ts',
  ])('rejects it in %s', async (file) => {
    await forbidden(code, file);
  });

  it.each(['src/map/sample.ts', 'src/views/sample.ts', 'src/extension.ts'])(
    'allows it in %s',
    async (file) => {
      await allowed(code, file);
    },
  );
});

describe('shared, graph and the webview import no Node modules (AGENTS.md)', () => {
  it.each([
    ['src/shared/sample.ts', "import { join } from 'node:path';\nexport const a = join('a');\n"],
    [
      'src/shared/sample.ts',
      "import { readFileSync } from 'fs';\nexport const a = readFileSync;\n",
    ],
    ['src/graph/sample.ts', "import { cpus } from 'node:os';\nexport const a = cpus;\n"],
    ['src/webview/sample.ts', "import { join } from 'node:path';\nexport const a = join('a');\n"],
    ['src/webview/sample.ts', "import { Buffer } from 'node:buffer';\nexport const a = Buffer;\n"],
    ['src/git/parse/sample.ts', "import { join } from 'node:path';\nexport const a = join('a');\n"],
  ])('rejects a Node import in %s', async (file, code) => {
    await forbidden(code, file);
  });

  it('lets the entry point of the worker use worker_threads', async () => {
    await allowed(
      "import { parentPort } from 'node:worker_threads';\nexport const a = parentPort;\n",
      'src/graph/worker.ts',
    );
  });

  it('allows Node modules in the layers that run in the extension host', async () => {
    await allowed(
      "import { join } from 'node:path';\nexport const a = join('a');\n",
      'src/map/sample.ts',
    );
  });
});

describe('no network and no telemetry (principle II, AC-01)', () => {
  it.each([
    ['http', "import { get } from 'node:http';\nget('http://x');\n"],
    ['https', "import { request } from 'node:https';\nrequest('https://x');\n"],
    ['https without the prefix', "import https from 'https';\nexport const a = https;\n"],
    ['net', "import { connect } from 'node:net';\nconnect(1);\n"],
    ['dgram', "import { createSocket } from 'node:dgram';\ncreateSocket('udp4');\n"],
    ['tls', "import { connect } from 'node:tls';\nconnect(1);\n"],
    ['http2', "import { connect } from 'node:http2';\nconnect('x');\n"],
    ['fetch', "void fetch('https://x');\n"],
    ['XMLHttpRequest', 'export const a = new XMLHttpRequest();\n'],
    ['WebSocket', "export const a = new WebSocket('wss://x');\n"],
    ['EventSource', "export const a = new EventSource('https://x');\n"],
    ['navigator.sendBeacon', "navigator.sendBeacon('https://x', 'data');\n"],
    ['globalThis.fetch', "void globalThis.fetch('https://x');\n"],
    ['window.fetch', "void window.fetch('https://x');\n"],
  ])('rejects %s in the extension', async (_name, code) => {
    await forbidden(code, 'src/map/sample.ts');
  });

  it.each([
    ['fetch', "void fetch('https://x');\n"],
    ['XMLHttpRequest', 'export const a = new XMLHttpRequest();\n'],
    ['WebSocket', "export const a = new WebSocket('wss://x');\n"],
    ['navigator.sendBeacon', "navigator.sendBeacon('https://x', 'data');\n"],
  ])('rejects %s in the webview', async (_name, code) => {
    await forbidden(code, 'src/webview/sample.ts');
  });

  it('does not stop the tests from using the network modules they need', async () => {
    await allowed(
      "import { get } from 'node:http';\nget('http://localhost');\n",
      'tests/unit/sample.ts',
    );
  });
});

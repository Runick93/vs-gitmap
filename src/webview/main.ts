// Webview entry point. Runs in the browser of the webview: no `vscode` module, no Node.
// For now: the `ready` -> `init` handshake and the states of the map; drawing comes with US2.
import {
  PROTOCOL_VERSION,
  parseExtensionMessage,
  type ExtensionMessage,
  type StatusName,
} from '../shared/protocol';
import type { NoDataReason } from '../shared/types';
import { renderStatusView, type StatusViewModel } from './status-view';

interface VsCodeApi {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

const vscode = acquireVsCodeApi();
const app = document.getElementById('app');

let strings: Record<string, string> = {};
let model: StatusViewModel = { status: 'loading', repoName: '', repoPath: '' };

function t(key: string): string {
  return strings[key] ?? key;
}

function show(next: Partial<StatusViewModel> & { status: StatusName }): void {
  model = { ...model, reason: undefined, detail: undefined, ...next };
  if (app) {
    renderStatusView(app, model, {
      t,
      openGitSettings: () => vscode.postMessage({ type: 'openGitSettings' }),
    });
  }
}

function handle(message: ExtensionMessage): void {
  switch (message.type) {
    case 'init':
      strings = message.l10n;
      model = { ...model, repoName: message.repo.name, repoPath: message.repo.path };
      // An unknown protocol version is shown as "No Data" instead of failing.
      show(
        message.protocolVersion === PROTOCOL_VERSION
          ? { status: 'loading' }
          : { status: 'nodata', reason: 'corrupt' as NoDataReason },
      );
      break;
    case 'status':
      show({ status: message.status, reason: message.reason, detail: message.detail });
      break;
    default:
      break;
  }
}

window.addEventListener('message', (event: MessageEvent<unknown>) => {
  const message = parseExtensionMessage(event.data);
  if (message) handle(message);
});

vscode.postMessage({ type: 'ready', protocolVersion: PROTOCOL_VERSION });

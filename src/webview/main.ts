// Webview entry point. Runs in the browser of the webview: no `vscode` module, no Node.
// For now: the `ready` -> `init` handshake and the loading state; the map comes with US2.
import { PROTOCOL_VERSION, parseExtensionMessage, type ExtensionMessage } from '../shared/protocol';

interface VsCodeApi {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

const vscode = acquireVsCodeApi();
const app = document.getElementById('app');
let strings: Record<string, string> = {};

function t(key: string): string {
  return strings[key] ?? key;
}

function show(text: string): void {
  if (app) app.textContent = text;
}

function handle(message: ExtensionMessage): void {
  switch (message.type) {
    case 'init':
      strings = message.l10n;
      // An unknown protocol version is shown as "No Data" instead of failing.
      show(message.protocolVersion === PROTOCOL_VERSION ? t('Loading…') : t('No Data'));
      break;
    case 'status':
      show(message.status === 'nodata' ? t('No Data') : t('Loading…'));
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

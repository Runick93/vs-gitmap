// Entry point of the "Commit details" tab of the bottom panel (RF-47). Runs in the browser of
// the webview: it draws the strip of the commit that the map selected, with the same code, and
// sends back "View changes" and "copy hash". It reads nothing from the repository.
import { PROTOCOL_VERSION, parseExtensionMessage } from '../shared/protocol';
import { defaultFormatDate } from './chrome';
import { buildStrip, type Strip } from './strip';

interface VsCodeApi {
  postMessage(message: unknown): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

const vscode = acquireVsCodeApi();
const app = document.getElementById('app');

let strings: Record<string, string> = {};
let strip: Strip | null = null;

const t = (key: string): string => strings[key] ?? key;

function build(): Strip {
  const built = buildStrip({
    t,
    formatDate: defaultFormatDate,
    onCopyHash: (hash) => vscode.postMessage({ type: 'copyHash', hash }),
    onViewChanges: (hash) => vscode.postMessage({ type: 'openChanges', hash }),
  });
  built.element.classList.add('strip-in-panel');
  app?.classList.add('details-root');
  app?.replaceChildren(built.element);
  built.show(null);
  return built;
}

window.addEventListener('message', (event: MessageEvent) => {
  const message = parseExtensionMessage(event.data);
  if (!message) return;
  switch (message.type) {
    case 'detailsInit':
      strings = message.l10n;
      strip = build();
      break;
    case 'detailsShow':
      strip?.show(message.commit);
      break;
    case 'commitDetail':
      if (message.detail) strip?.setDetail(message.detail);
      else if (message.error !== undefined) strip?.setError(message.error);
      break;
    default:
      break;
  }
});

vscode.postMessage({ type: 'ready', protocolVersion: PROTOCOL_VERSION });

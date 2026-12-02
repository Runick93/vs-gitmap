// HTML of the map webview: strict CSP, nonce and packaged resources only
// (constitution principle II, research R13). Must not import `vscode`.
import { randomBytes } from 'node:crypto';

export interface WebviewHtmlOptions {
  /** `webview.cspSource`. */
  cspSource: string;
  nonce: string;
  /** `webview.asWebviewUri` of `dist/webview/main.js`. */
  scriptUri: string;
  /** `webview.asWebviewUri` of `dist/webview/styles.css`. */
  styleUri: string;
  title: string;
  /** `vscode.env.language`. */
  lang: string;
}

/** 128 bits of randomness as 32 hexadecimal characters. */
export function createNonce(): string {
  return randomBytes(16).toString('hex');
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildWebviewHtml(options: WebviewHtmlOptions): string {
  const { cspSource, nonce, scriptUri, styleUri } = options;
  if (!/^[A-Za-z0-9]{16,}$/.test(nonce)) throw new Error('invalid nonce');
  // `webview.cspSource` is a list of sources, such as "'self' https://*.vscode-cdn.net".
  if (/["<>;\r\n]/.test(cspSource) || cspSource.trim() === '') throw new Error('invalid cspSource');

  // Dynamic styles are applied from code (CSSOM), never with `style` attributes or blocks.
  const csp = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src ${cspSource}`,
    `font-src ${cspSource}`,
    `img-src ${cspSource} data:`,
    "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');

  return `<!DOCTYPE html>
<html lang="${escapeHtml(options.lang)}">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(options.title)}</title>
<link rel="stylesheet" href="${escapeHtml(styleUri)}">
</head>
<body>
<div id="app"></div>
<script nonce="${nonce}" src="${escapeHtml(scriptUri)}"></script>
</body>
</html>
`;
}

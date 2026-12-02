// Entry point of the extension (extension host). Wires the modules together; features are
// registered here by their own phases (see specs/001-gitmap-branch-map/tasks.md).
import * as vscode from 'vscode';
import { createLogger, type Logger } from './shared/log';
import type { GitMapTestApi, TestMessageEvent } from './shared/types';

/** Everything the modules share. */
export interface Services {
  context: vscode.ExtensionContext;
  logger: Logger;
  /** Emits the map messages of both directions; only exposed to the test harness. */
  testEvents: vscode.EventEmitter<TestMessageEvent>;
}

export function activate(context: vscode.ExtensionContext): GitMapTestApi | undefined {
  const channel = vscode.window.createOutputChannel('GitMap');
  const testEvents = new vscode.EventEmitter<TestMessageEvent>();
  context.subscriptions.push(channel, testEvents);

  // The output channel never shows paths outside the folders of the open repositories.
  const logger = createLogger(
    (line) => channel.appendLine(line),
    () => (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath),
  );
  logger.info('GitMap activated');

  const services: Services = { context, logger, testEvents };
  void services;

  // Only the integration tests get an API (`ExtensionMode.Test`); real users get none.
  if (context.extensionMode === vscode.ExtensionMode.Test) {
    return { onMessage: (listener) => testEvents.event(listener) };
  }
  return undefined;
}

export function deactivate(): void {
  // Disposables are released through `context.subscriptions`.
}

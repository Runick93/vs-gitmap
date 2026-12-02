// Entry point of the worker thread: reads the history with git, lays out the map and sends it in
// blocks, so that none of this work runs in the extension host that other extensions share
// (constitution principle IV). Must not import `vscode`.
import { parentPort } from 'node:worker_threads';
import { readHistory } from '../git/history';
import { noDataFromError } from '../map/nodata';
import { snapshotToMessages } from './blocks';
import { layout } from './layout';
import type { WorkerRequest, WorkerResponse } from './messages';

const port = parentPort;
if (!port) throw new Error('worker.ts must run as a worker thread');

const running = new Map<number, AbortController>();
const post = (response: WorkerResponse): void => port.postMessage(response);

async function load(request: Extract<WorkerRequest, { type: 'load' }>): Promise<void> {
  const controller = new AbortController();
  running.set(request.id, controller);
  try {
    const input = await readHistory({
      cwd: request.cwd,
      gitPath: request.gitPath,
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    if (input.commits.length === 0) {
      post({ type: 'error', id: request.id, noData: { reason: 'empty' } });
      return;
    }
    const { blocks, end } = snapshotToMessages(layout(input), undefined, request.recenterOnHead);
    if (controller.signal.aborted) return;
    for (const message of blocks) post({ type: 'block', id: request.id, message });
    post({ type: 'end', id: request.id, message: end });
  } catch (error) {
    if (!controller.signal.aborted) {
      post({ type: 'error', id: request.id, noData: noDataFromError(error) });
    }
  } finally {
    running.delete(request.id);
  }
}

port.on('message', (request: WorkerRequest) => {
  if (request.type === 'cancel') running.get(request.id)?.abort();
  else void load(request);
});

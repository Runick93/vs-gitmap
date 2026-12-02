// Messages between the extension and the worker thread that reads git and lays out the map.
// Types only: nothing here runs. Must not import `vscode`.
import type { NoData } from '../map/nodata';
import type { SnapshotEndMessage, SnapshotMessage } from '../shared/protocol';

export interface LoadRequest {
  type: 'load';
  /** Identifies the load, so answers of a cancelled one can be told apart. */
  id: number;
  cwd: string;
  gitPath: string;
  /** The webview should centre on HEAD when it gets the result (an update). */
  recenterOnHead: boolean;
}

export interface CancelRequest {
  type: 'cancel';
  id: number;
}

export type WorkerRequest = LoadRequest | CancelRequest;

export type WorkerResponse =
  | { type: 'block'; id: number; message: SnapshotMessage }
  | { type: 'end'; id: number; message: SnapshotEndMessage }
  | { type: 'error'; id: number; noData: NoData };

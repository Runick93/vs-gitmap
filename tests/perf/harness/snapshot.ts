// Snapshot of a repository of 5,000 commits for the browser harness of AC-45: the same blocks
// the extension would send to the webview, produced by the same code (history, layout, blocks)
// run in Node, and saved as a script that the harness page loads.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { readHistory } from '../../../src/git/history';
import { snapshotToMessages } from '../../../src/graph/blocks';
import { layout } from '../../../src/graph/layout';
import { PROTOCOL_VERSION } from '../../../src/shared/protocol';
import type { ExtensionMessage } from '../../../src/shared/protocol';
import { buildPerfRepo } from '../../fixtures/perf';

export interface HarnessSnapshot {
  init: ExtensionMessage;
  blocks: ExtensionMessage[];
  end: ExtensionMessage;
}

/** Where the harness page expects the generated snapshot. */
export const SNAPSHOT_FILE = join(__dirname, '.generated', 'snapshot.js');

export async function generateSnapshot(commits = 5000): Promise<HarnessSnapshot> {
  const repo = await buildPerfRepo({ commits });
  try {
    const input = await readHistory({ cwd: repo.dir });
    const { blocks, end } = snapshotToMessages(layout(input));
    return {
      init: {
        type: 'init',
        protocolVersion: PROTOCOL_VERSION,
        repo: { name: 'perf', path: '/perf' },
        theme: 'dark',
        reduceMotion: false,
        stripHeight: 240,
        detailsInPanel: false,
        l10n: {},
        state: null,
      },
      blocks,
      end,
    };
  } finally {
    await repo.dispose();
  }
}

export async function writeSnapshotFile(commits = 5000, file = SNAPSHOT_FILE): Promise<string> {
  const snapshot = await generateSnapshot(commits);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, `window.__GITMAP_SNAPSHOT = ${JSON.stringify(snapshot)};\n`, 'utf8');
  return file;
}

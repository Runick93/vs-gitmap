// AC-44: opening a repository of 5,000 commits takes less than 1.5 s until the first draw
// (p95 of 20 openings: at least 19 under the limit). Run with `npm run test:perf`; it is kept
// Measured on 2026-12-02: Intel Core i7-8700T (12 logical cores), 16 GB, local SSD, Windows 11,
// VS Code stable: min 799 ms, median 820 ms, p95 844 ms, max 1046 ms; 0 of 20 over 1.5 s.
// Kept apart from the normal suite because it is slow and depends on the machine (quickstart.md).
import * as assert from 'node:assert';
import { performance } from 'node:perf_hooks';
import * as vscode from 'vscode';
import type { OpenFolderResult } from '../../src/shared/types';
import { buildPerfRepo } from '../fixtures/perf';
import { Recorder, closeAllEditors, withRepo } from '../integration/helpers/harness';

const RUNS = 20;
const LIMIT_MS = 1500;
const ALLOWED_SLOW = 1;

suite('performance: open a map of 5,000 commits (AC-44)', function () {
  this.timeout(900_000);

  test(`at least ${RUNS - ALLOWED_SLOW} of ${RUNS} openings take less than ${LIMIT_MS} ms`, async () => {
    await withRepo(
      () => buildPerfRepo({ commits: 5000 }),
      async ({ repo, api }) => {
        const times: number[] = [];
        for (let run = 0; run < RUNS; run++) {
          const recorder = new Recorder(api);
          try {
            const start = performance.now();
            const result = await vscode.commands.executeCommand<OpenFolderResult>(
              'gitmap.openFolder',
              vscode.Uri.file(repo.dir),
            );
            assert.strictEqual(result.outcome, 'opened');
            const rendered = await recorder.waitFor(
              (e) =>
                e.direction === 'fromWebview' &&
                (e.message as { type?: string }).type === 'rendered',
              60_000,
            );
            times.push(performance.now() - start);
            assert.strictEqual((rendered.message as { commits: number }).commits, 5000);
          } finally {
            recorder.dispose();
            await api.resetState();
            await closeAllEditors();
          }
        }
        const sorted = [...times].sort((a, b) => a - b);
        const slow = times.filter((ms) => ms >= LIMIT_MS).length;
        console.log(
          `AC-44 open ${RUNS}x: min ${sorted[0]?.toFixed(0)} ms, median ${sorted[Math.floor(RUNS / 2)]?.toFixed(0)} ms, ` +
            `p95 ${sorted[Math.ceil(RUNS * 0.95) - 1]?.toFixed(0)} ms, max ${sorted[RUNS - 1]?.toFixed(0)} ms, over the limit: ${slow}`,
        );
        assert.ok(slow <= ALLOWED_SLOW, `${slow} of ${RUNS} openings took ${LIMIT_MS} ms or more`);
      },
    );
  });
});

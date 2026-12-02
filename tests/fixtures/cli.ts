// `npm run fixtures -- <name>`: builds a test repository and prints its folder.
//   names: any scenario of scenarios.ts, `perf-5000`, `perf-10000` or `perf-<n>`
//   `npm run fixtures -- list` prints the available names.
// The repository lives in a temporary folder and is not removed: delete it when done.
import { buildPerfRepo } from './perf';
import { SCENARIOS } from './scenarios';

async function main(): Promise<void> {
  const name = process.argv[2];
  if (!name || name === 'list' || name === '--help') {
    console.log(
      [
        'Available fixtures:',
        ...Object.keys(SCENARIOS),
        'perf-5000',
        'perf-10000',
        'perf-<n>',
      ].join('\n  '),
    );
    return;
  }

  const perf = /^perf-(\d+)$/.exec(name);
  if (perf) {
    const repo = await buildPerfRepo({ commits: Number(perf[1]) });
    console.log(repo.dir);
    return;
  }

  const factory = SCENARIOS[name];
  if (!factory) {
    console.error(`Unknown fixture "${name}". Run \`npm run fixtures -- list\`.`);
    process.exitCode = 1;
    return;
  }
  console.log((await factory()).dir);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});

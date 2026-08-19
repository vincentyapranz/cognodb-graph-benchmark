import { readFileSync } from 'node:fs';
import { listConfiguredAdapters } from './adapters/registry.js';
import { runFullBenchmark, saveResult, loadAllResults } from './harness/runner.js';
import { renderResultsMatrix, renderCharts } from './report/render-readme.js';
import type { NodeRow, EdgeRow } from './adapters/types.js';

export interface ParsedArgs {
  command: 'run' | 'report';
  platform?: string;
  dryRun: boolean;
}

export function parseArgs(argv: string[]): ParsedArgs {
  const [command, ...rest] = argv;
  if (command !== 'run' && command !== 'report') {
    throw new Error(`Unknown command: ${command}`);
  }
  let platform: string | undefined;
  let dryRun = false;
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--platform') platform = rest[i + 1];
    if (rest[i] === '--dry-run') dryRun = true;
  }
  return { command, platform, dryRun };
}

function loadSampleCsvs(): { nodes: NodeRow[]; edges: EdgeRow[] } {
  const nodesCsv = readFileSync('data/samples/pokec-sample-nodes.csv', 'utf-8').trim().split('\n');
  const edgesCsv = readFileSync('data/samples/pokec-sample-edges.csv', 'utf-8').trim().split('\n');

  const nodes: NodeRow[] = nodesCsv.slice(1).map((line) => {
    const [id, age, gender, region] = line.split(',');
    return { id, age: Number(age), gender, region };
  });
  const edges: EdgeRow[] = edgesCsv.slice(1).map((line) => {
    const [from, to] = line.split(',');
    return { from, to };
  });
  return { nodes, edges };
}

async function runCommand(args: ParsedArgs): Promise<void> {
  const configured = listConfiguredAdapters();
  const targets = args.platform ? configured.filter((a) => a.key === args.platform) : configured;

  if (targets.length === 0) {
    console.log('No configured platforms to run. Check .env against .env.example.');
    return;
  }

  if (args.dryRun) {
    console.log(`Dry run — would benchmark: ${targets.map((a) => a.displayName).join(', ')}`);
    return;
  }

  const { nodes, edges } = loadSampleCsvs();
  const startIds = nodes.slice(0, 20).map((n) => n.id);
  const regions = [...new Set(nodes.map((n) => n.region))];

  for (const adapter of targets) {
    console.log(`Benchmarking ${adapter.displayName}...`);
    await adapter.connect();
    try {
      const result = await runFullBenchmark(adapter, nodes, edges, {
        startIds,
        regions,
        iterations: 100,
        warmupIterations: 10,
        mixedConcurrencies: [1, 10, 40],
        mixedDurationMs: 5000,
        // Free-tier / resource-constrained instances (e.g. CognoDB's 0.5 vCPU / 256MB tier)
        // can time out on a single UNWIND over the full sample. Load in smaller batches instead.
        // 500 was chosen after live diagnostics against the real instance: batches around
        // 5000 rows intermittently hit "context deadline exceeded" (likely transient
        // congestion on the shared free tier, since the same 5000-row batch succeeded in
        // isolation seconds later), while 500-row batches completed reliably in ~250-500ms.
        ingestChunkSize: 500,
      });
      const path = saveResult(result);
      console.log(`  wrote ${path}`);
    } finally {
      await adapter.disconnect();
    }
  }
}

function reportCommand(): void {
  const results = loadAllResults();
  const markdown = renderResultsMatrix(results);
  console.log(markdown);
  if (results.length > 0) {
    const written = renderCharts(results, 'results/charts');
    console.log(`\nWrote ${written.length} chart(s) to results/charts/`);
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.command === 'run') await runCommand(args);
  if (args.command === 'report') reportCommand();
}

if (process.argv[1]?.endsWith('cli.ts') || process.argv[1]?.endsWith('cli.js')) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}

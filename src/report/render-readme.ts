import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PlatformRunResult } from '../harness/runner.js';
import { barChartSvg } from './charts.js';

function row(label: string, results: PlatformRunResult[], pick: (r: PlatformRunResult) => { p50: number; p95: number }): string {
  const cells = results.map((r) => {
    const { p50, p95 } = pick(r);
    return `${p50.toFixed(2)} / ${p95.toFixed(2)}`;
  });
  return `| ${label} (p50/p95 ms) | ${cells.join(' | ')} |`;
}

export function renderResultsMatrix(results: PlatformRunResult[]): string {
  if (results.length === 0) {
    return '_No results yet — no results/runs/*.json files were found. Run `npm run bench` for at least one configured platform first._';
  }

  const header = `| Metric | ${results.map((r) => r.displayName).join(' | ')} |`;
  const divider = `| --- | ${results.map(() => '---').join(' | ')} |`;

  const ingestRow = `| Ingest (nodes/s, rels/s, total ms) | ${results
    .map((r) => `${r.ingest.nodesPerSecond.toFixed(0)} / ${r.ingest.relationshipsPerSecond.toFixed(0)} / ${r.ingest.totalWallClockMs.toFixed(0)}`)
    .join(' | ')} |`;

  const lines = [
    header,
    divider,
    ingestRow,
    row('1-hop traversal', results, (r) => r.traversal[1].summary),
    row('2-hop traversal', results, (r) => r.traversal[2].summary),
    row('3-hop traversal', results, (r) => r.traversal[3].summary),
    row('Point lookup', results, (r) => r.pointLookup.summary),
    row('Filtered lookup', results, (r) => r.filteredLookup.summary),
    row('Aggregation', results, (r) => r.aggregation.summary),
  ];

  const mixedHeader = `\n\n**Mixed workload (sustained ops/sec by concurrency):**\n\n| Platform | ${results[0].mixed.map((m) => `${m.concurrency} clients`).join(' | ')} |`;
  const mixedDivider = `| --- | ${results[0].mixed.map(() => '---').join(' | ')} |`;
  const mixedRows = results.map(
    (r) => `| ${r.displayName} | ${r.mixed.map((m) => m.sustainedOpsPerSecond.toFixed(1)).join(' | ')} |`
  );

  const footprintRows = [
    '\n\n**Footprint:**\n',
    '| Platform | Stored bytes | Memory bytes | Note |',
    '| --- | --- | --- | --- |',
    ...results.map((r) => `| ${r.displayName} | ${r.footprint.storedBytes ?? 'n/a'} | ${r.footprint.memoryBytes ?? 'n/a'} | ${r.footprint.note} |`),
  ];

  return [...lines, mixedHeader, mixedDivider, ...mixedRows, ...footprintRows].join('\n');
}

export function renderCharts(results: PlatformRunResult[], outDir: string): string[] {
  mkdirSync(outDir, { recursive: true });
  const written: string[] = [];

  const chartSpecs: { file: string; title: string; pick: (r: PlatformRunResult) => number }[] = [
    { file: 'traversal-1hop-p95.svg', title: '1-hop traversal p95 (ms)', pick: (r) => r.traversal[1].summary.p95 },
    { file: 'traversal-2hop-p95.svg', title: '2-hop traversal p95 (ms)', pick: (r) => r.traversal[2].summary.p95 },
    { file: 'traversal-3hop-p95.svg', title: '3-hop traversal p95 (ms)', pick: (r) => r.traversal[3].summary.p95 },
    { file: 'ingest-throughput.svg', title: 'Ingest throughput (rels/sec)', pick: (r) => r.ingest.relationshipsPerSecond },
  ];

  for (const spec of chartSpecs) {
    const svg = barChartSvg(spec.title, results.map((r) => ({ label: r.displayName, value: spec.pick(r) })));
    const path = join(outDir, spec.file);
    writeFileSync(path, svg);
    written.push(path);
  }

  return written;
}

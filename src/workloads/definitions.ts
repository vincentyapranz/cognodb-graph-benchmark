import type { EdgeRow, GraphAdapter, NodeRow } from '../adapters/types.js';
import { summarize, type Summary } from '../harness/percentiles.js';

export interface WorkloadResult {
  name: string;
  unit: 'ms' | 'ops/sec';
  summary: Summary;
}

export interface IngestResult {
  nodesPerSecond: number;
  relationshipsPerSecond: number;
  totalWallClockMs: number;
}

async function timeMs<T>(fn: () => Promise<T>): Promise<{ result: T; ms: number }> {
  const start = performance.now();
  const result = await fn();
  return { result, ms: performance.now() - start };
}

export async function runIngestWorkload(adapter: GraphAdapter, nodes: NodeRow[], edges: EdgeRow[]): Promise<IngestResult> {
  const { ms } = await timeMs(() => adapter.loadBatch(nodes, edges));
  const seconds = Math.max(ms / 1000, 0.001);
  return {
    nodesPerSecond: nodes.length / seconds,
    relationshipsPerSecond: edges.length / seconds,
    totalWallClockMs: ms,
  };
}

async function measured(
  name: string,
  iterations: number,
  warmupIterations: number,
  op: (i: number) => Promise<unknown>
): Promise<WorkloadResult> {
  for (let i = 0; i < warmupIterations; i += 1) await op(i);
  const samples: number[] = [];
  for (let i = 0; i < iterations; i += 1) {
    const { ms } = await timeMs(() => op(i));
    samples.push(ms);
  }
  return { name, unit: 'ms', summary: summarize(samples) };
}

export async function runTraversalWorkload(
  adapter: GraphAdapter,
  startIds: string[],
  hops: 1 | 2 | 3,
  iterations: number,
  warmupIterations: number
): Promise<WorkloadResult> {
  return measured(`traversal-${hops}hop`, iterations, warmupIterations, (i) =>
    adapter.traverse(startIds[i % startIds.length], hops)
  );
}

export async function runPointLookupWorkload(
  adapter: GraphAdapter,
  ids: string[],
  iterations: number,
  warmupIterations: number
): Promise<WorkloadResult> {
  return measured('point-lookup', iterations, warmupIterations, (i) => adapter.pointLookup(ids[i % ids.length]));
}

export async function runFilteredLookupWorkload(
  adapter: GraphAdapter,
  regions: string[],
  iterations: number,
  warmupIterations: number
): Promise<WorkloadResult> {
  return measured('filtered-lookup', iterations, warmupIterations, (i) => adapter.filteredLookup(regions[i % regions.length]));
}

export async function runAggregationWorkload(
  adapter: GraphAdapter,
  iterations: number,
  warmupIterations: number
): Promise<WorkloadResult> {
  return measured('aggregation-by-region', iterations, warmupIterations, () => adapter.aggregateByRegion());
}

export interface MixedWorkloadResult {
  concurrency: number;
  sustainedOpsPerSecond: number;
  readWriteMix: string;
}

export async function runMixedWorkload(adapter: GraphAdapter, concurrency: number, durationMs: number): Promise<MixedWorkloadResult> {
  const deadline = performance.now() + durationMs;
  let completed = 0;
  let writeSeq = 0;

  async function worker() {
    while (performance.now() < deadline) {
      if (Math.random() < 0.8) {
        await adapter.mixedRead();
      } else {
        writeSeq += 1;
        await adapter.mixedWrite(writeSeq);
      }
      completed += 1;
    }
  }

  const start = performance.now();
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const elapsedSeconds = (performance.now() - start) / 1000;

  return {
    concurrency,
    sustainedOpsPerSecond: completed / Math.max(elapsedSeconds, 0.001),
    readWriteMix: '80/20',
  };
}

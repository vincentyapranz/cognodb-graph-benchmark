import type { EdgeRow, FootprintInfo, GraphAdapter, NodeRow } from '../adapters/types.js';
import {
  runIngestWorkload,
  runTraversalWorkload,
  runPointLookupWorkload,
  runFilteredLookupWorkload,
  runAggregationWorkload,
  runMixedWorkload,
  type IngestResult,
  type WorkloadResult,
  type MixedWorkloadResult,
} from '../workloads/definitions.js';
export { saveResult, loadAllResults } from './results-store.js';

export interface RunConfig {
  startIds: string[];
  regions: string[];
  iterations: number;
  warmupIterations: number;
  mixedConcurrencies: number[];
  mixedDurationMs: number;
  /** Optional: load nodes/edges via this many rows per adapter.loadBatch() call instead of one
   *  giant call, to avoid timing out resource-constrained instances. Omit for the previous
   *  single-call behavior. */
  ingestChunkSize?: number;
}

export interface PlatformRunResult {
  platformKey: string;
  displayName: string;
  timestamp: string;
  ingest: IngestResult;
  traversal: Record<1 | 2 | 3, WorkloadResult>;
  pointLookup: WorkloadResult;
  filteredLookup: WorkloadResult;
  aggregation: WorkloadResult;
  mixed: MixedWorkloadResult[];
  footprint: FootprintInfo;
}

export async function runFullBenchmark(
  adapter: GraphAdapter,
  nodes: NodeRow[],
  edges: EdgeRow[],
  config: RunConfig
): Promise<PlatformRunResult> {
  await adapter.wipe();
  const ingest = await runIngestWorkload(adapter, nodes, edges, config.ingestChunkSize);
  await adapter.ensureIndexes();

  const traversal = {
    1: await runTraversalWorkload(adapter, config.startIds, 1, config.iterations, config.warmupIterations),
    2: await runTraversalWorkload(adapter, config.startIds, 2, config.iterations, config.warmupIterations),
    3: await runTraversalWorkload(adapter, config.startIds, 3, config.iterations, config.warmupIterations),
  } as const;

  const pointLookup = await runPointLookupWorkload(adapter, config.startIds, config.iterations, config.warmupIterations);
  const filteredLookup = await runFilteredLookupWorkload(adapter, config.regions, config.iterations, config.warmupIterations);
  const aggregation = await runAggregationWorkload(adapter, config.iterations, config.warmupIterations);

  const mixed: MixedWorkloadResult[] = [];
  for (const concurrency of config.mixedConcurrencies) {
    mixed.push(await runMixedWorkload(adapter, concurrency, config.mixedDurationMs));
  }

  const footprint = await adapter.footprint();

  return {
    platformKey: adapter.key,
    displayName: adapter.displayName,
    timestamp: new Date().toISOString(),
    ingest,
    traversal,
    pointLookup,
    filteredLookup,
    aggregation,
    mixed,
    footprint,
  };
}

import { describe, expect, it } from 'vitest';
import { createFakeAdapter } from '../adapters/fake.adapter.js';
import {
  runIngestWorkload,
  runTraversalWorkload,
  runPointLookupWorkload,
  runFilteredLookupWorkload,
  runAggregationWorkload,
  runMixedWorkload,
} from './definitions.js';

function fixture() {
  const nodes = Array.from({ length: 20 }, (_, i) => ({
    id: String(i),
    age: 20 + i,
    gender: i % 2 === 0 ? 'male' : 'female',
    region: i < 10 ? 'north' : 'south',
  }));
  const edges = nodes.slice(0, -1).map((n, i) => ({ from: n.id, to: nodes[i + 1].id }));
  return { nodes, edges };
}

describe('workload definitions', () => {
  it('runIngestWorkload reports throughput and wall-clock time', async () => {
    const adapter = createFakeAdapter();
    await adapter.connect();
    const { nodes, edges } = fixture();
    const result = await runIngestWorkload(adapter, nodes, edges);
    expect(result.nodesPerSecond).toBeGreaterThan(0);
    expect(result.relationshipsPerSecond).toBeGreaterThan(0);
    expect(result.totalWallClockMs).toBeGreaterThanOrEqual(0);
  });

  it('runTraversalWorkload runs the stated iteration count after warm-up and returns p50/p95', async () => {
    const adapter = createFakeAdapter();
    await adapter.connect();
    const { nodes, edges } = fixture();
    await adapter.loadBatch(nodes, edges);
    const result = await runTraversalWorkload(adapter, ['0', '1'], 2, 10, 2);
    expect(result.summary.count).toBe(10);
    expect(result.summary.p95).toBeGreaterThanOrEqual(result.summary.p50);
    expect(result.unit).toBe('ms');
  });

  it('runPointLookupWorkload and runFilteredLookupWorkload return ms summaries', async () => {
    const adapter = createFakeAdapter();
    await adapter.connect();
    const { nodes, edges } = fixture();
    await adapter.loadBatch(nodes, edges);
    const point = await runPointLookupWorkload(adapter, ['0', '1'], 5, 1);
    const filtered = await runFilteredLookupWorkload(adapter, ['north', 'south'], 5, 1);
    expect(point.summary.count).toBe(5);
    expect(filtered.summary.count).toBe(5);
  });

  it('runAggregationWorkload returns a ms summary', async () => {
    const adapter = createFakeAdapter();
    await adapter.connect();
    const { nodes, edges } = fixture();
    await adapter.loadBatch(nodes, edges);
    const result = await runAggregationWorkload(adapter, 5, 1);
    expect(result.summary.count).toBe(5);
  });

  it('runMixedWorkload reports sustained ops/sec at the requested concurrency', async () => {
    const adapter = createFakeAdapter();
    await adapter.connect();
    const { nodes, edges } = fixture();
    await adapter.loadBatch(nodes, edges);
    const result = await runMixedWorkload(adapter, 4, 200);
    expect(result.concurrency).toBe(4);
    expect(result.sustainedOpsPerSecond).toBeGreaterThan(0);
    expect(result.readWriteMix).toBe('80/20');
  });
});

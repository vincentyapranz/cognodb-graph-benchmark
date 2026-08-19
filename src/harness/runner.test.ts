import { describe, expect, it, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeAdapter } from '../adapters/fake.adapter.js';
import { runFullBenchmark, saveResult, loadAllResults } from './runner.js';

function fixture() {
  const nodes = Array.from({ length: 12 }, (_, i) => ({
    id: String(i),
    age: 20 + i,
    gender: i % 2 === 0 ? 'male' : 'female',
    region: i < 6 ? 'north' : 'south',
  }));
  const edges = nodes.slice(0, -1).map((n, i) => ({ from: n.id, to: nodes[i + 1].id }));
  return { nodes, edges };
}

describe('runFullBenchmark', () => {
  it('produces a result covering every required metric category', async () => {
    const adapter = createFakeAdapter();
    await adapter.connect();
    const { nodes, edges } = fixture();
    const result = await runFullBenchmark(adapter, nodes, edges, {
      startIds: ['0', '1'],
      regions: ['north', 'south'],
      iterations: 5,
      warmupIterations: 1,
      mixedConcurrencies: [1, 4],
      mixedDurationMs: 100,
    });

    expect(result.platformKey).toBe('fake');
    expect(result.ingest.nodesPerSecond).toBeGreaterThan(0);
    expect(result.traversal[1].summary.count).toBe(5);
    expect(result.traversal[2].summary.count).toBe(5);
    expect(result.traversal[3].summary.count).toBe(5);
    expect(result.pointLookup.summary.count).toBe(5);
    expect(result.filteredLookup.summary.count).toBe(5);
    expect(result.aggregation.summary.count).toBe(5);
    expect(result.mixed).toHaveLength(2);
    expect(result.footprint.note).toMatch(/not observable/i);
  });
});

describe('saveResult / loadAllResults', () => {
  let dir: string;

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('round-trips a result through disk', async () => {
    dir = mkdtempSync(join(tmpdir(), 'bench-results-'));
    const adapter = createFakeAdapter();
    await adapter.connect();
    const { nodes, edges } = fixture();
    const result = await runFullBenchmark(adapter, nodes, edges, {
      startIds: ['0'],
      regions: ['north'],
      iterations: 3,
      warmupIterations: 1,
      mixedConcurrencies: [1],
      mixedDurationMs: 50,
    });

    const path = saveResult(result, dir);
    expect(path).toMatch(/fake.*\.json$/);

    const loaded = loadAllResults(dir);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].platformKey).toBe('fake');
  });
});

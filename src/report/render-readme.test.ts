import { describe, expect, it } from 'vitest';
import { renderResultsMatrix } from './render-readme.js';
import type { PlatformRunResult } from '../harness/runner.js';

function fixtureResult(platformKey: string): PlatformRunResult {
  const summary = { count: 100, mean: 5, min: 1, max: 20, p50: 4, p95: 15 };
  const workload = { name: 'x', unit: 'ms' as const, summary };
  return {
    platformKey,
    displayName: platformKey,
    timestamp: '2026-08-19T00:00:00.000Z',
    ingest: { nodesPerSecond: 1000, relationshipsPerSecond: 2000, totalWallClockMs: 5000 },
    traversal: { 1: workload, 2: workload, 3: workload },
    pointLookup: workload,
    filteredLookup: workload,
    aggregation: workload,
    mixed: [{ concurrency: 1, sustainedOpsPerSecond: 50, readWriteMix: '80/20' }],
    footprint: { storedBytes: null, memoryBytes: null, note: 'not observable' },
  };
}

describe('renderResultsMatrix', () => {
  it('includes every platform display name and p50/p95 columns', () => {
    const markdown = renderResultsMatrix([fixtureResult('cognodb'), fixtureResult('neo4j')]);
    expect(markdown).toContain('cognodb');
    expect(markdown).toContain('neo4j');
    expect(markdown).toContain('p50');
    expect(markdown).toContain('p95');
  });

  it('says so explicitly when given no results', () => {
    const markdown = renderResultsMatrix([]);
    expect(markdown).toMatch(/no results/i);
  });
});

import { describe, expect, it } from 'vitest';
import { sampleInducedSubgraph } from './sample-pokec.js';

describe('sampleInducedSubgraph', () => {
  const edges: [number, number][] = [
    [1, 2], [2, 3], [3, 100], [1, 50], [50, 51], [99, 1],
  ];

  it('keeps only edges where both endpoints are <= maxNodeId', () => {
    const result = sampleInducedSubgraph(edges, 51);
    expect(result.edges).toEqual([[1, 2], [2, 3], [1, 50], [50, 51]]);
  });

  it('collects the exact set of node ids touched by the kept edges', () => {
    const result = sampleInducedSubgraph(edges, 51);
    expect(result.nodeIds.sort((a, b) => a - b)).toEqual([1, 2, 3, 50, 51]);
  });

  it('is deterministic across repeated calls with the same input', () => {
    const first = sampleInducedSubgraph(edges, 50);
    const second = sampleInducedSubgraph(edges, 50);
    expect(second).toEqual(first);
  });

  it('returns empty results when maxNodeId excludes everything', () => {
    const result = sampleInducedSubgraph(edges, 0);
    expect(result.edges).toEqual([]);
    expect(result.nodeIds).toEqual([]);
  });
});

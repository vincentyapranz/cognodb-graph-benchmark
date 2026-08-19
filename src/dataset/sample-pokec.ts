export interface SampleResult {
  nodeIds: number[];
  edges: [number, number][];
}

export function sampleInducedSubgraph(edges: Iterable<[number, number]>, maxNodeId: number): SampleResult {
  const nodeIds = new Set<number>();
  const keptEdges: [number, number][] = [];

  for (const [from, to] of edges) {
    if (from <= maxNodeId && to <= maxNodeId) {
      keptEdges.push([from, to]);
      nodeIds.add(from);
      nodeIds.add(to);
    }
  }

  return { nodeIds: [...nodeIds], edges: keptEdges };
}

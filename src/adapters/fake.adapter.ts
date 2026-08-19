import type { EdgeRow, FootprintInfo, GraphAdapter, IndexInfo, NodeRow } from './types.js';

export function createFakeAdapter(): GraphAdapter {
  const nodes = new Map<string, NodeRow>();
  const adjacency = new Map<string, Set<string>>();
  let writeSeq = 0;

  return {
    key: 'fake',
    displayName: 'Fake In-Memory Adapter',

    async connect() {},
    async disconnect() {},

    async wipe() {
      nodes.clear();
      adjacency.clear();
    },

    async loadBatch(newNodes: NodeRow[], edges: EdgeRow[]) {
      for (const n of newNodes) nodes.set(n.id, n);
      for (const e of edges) {
        if (!adjacency.has(e.from)) adjacency.set(e.from, new Set());
        adjacency.get(e.from)!.add(e.to);
      }
      return { nodesLoaded: newNodes.length, edgesLoaded: edges.length };
    },

    async ensureIndexes(): Promise<IndexInfo[]> {
      return [{ property: 'region', present: true }];
    },

    async traverse(startId: string, hops: 1 | 2 | 3) {
      let frontier = new Set([startId]);
      const visited = new Set([startId]);
      for (let h = 0; h < hops; h += 1) {
        const next = new Set<string>();
        for (const id of frontier) {
          for (const neighbor of adjacency.get(id) ?? []) {
            if (!visited.has(neighbor)) {
              visited.add(neighbor);
              next.add(neighbor);
            }
          }
        }
        frontier = next;
      }
      return visited.size - 1;
    },

    async pointLookup(id: string) {
      return nodes.has(id);
    },

    async filteredLookup(region: string) {
      let count = 0;
      for (const n of nodes.values()) if (n.region === region) count += 1;
      return count;
    },

    async aggregateByRegion() {
      const counts: Record<string, number> = {};
      for (const n of nodes.values()) counts[n.region] = (counts[n.region] ?? 0) + 1;
      return counts;
    },

    async mixedRead() {
      const ids = [...nodes.keys()];
      if (ids.length > 0) await this.pointLookup(ids[Math.floor(Math.random() * ids.length)]);
    },

    async mixedWrite() {
      writeSeq += 1;
      const id = `synthetic-${writeSeq}`;
      nodes.set(id, { id, age: 0, gender: 'unknown', region: 'synthetic' });
    },

    async footprint(): Promise<FootprintInfo> {
      return { storedBytes: null, memoryBytes: null, note: 'not observable (fake adapter)' };
    },
  };
}

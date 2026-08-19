import neo4j from 'neo4j-driver';
import { getPlatformConfig } from '../config/env.js';
import type { EdgeRow, FootprintInfo, GraphAdapter, IndexInfo, NodeRow } from './types.js';

function config() {
  const platform = getPlatformConfig().find((c) => c.key === 'memgraph');
  if (!platform?.configured) throw new Error('Memgraph Cloud is not configured (see .env.example)');
  return {
    uri: platform.raw.MEMGRAPH_URI!,
    user: platform.raw.MEMGRAPH_USER!,
    password: platform.raw.MEMGRAPH_PASSWORD!,
  };
}

export function createMemgraphAdapter(): GraphAdapter {
  let driver: ReturnType<typeof neo4j.driver> | undefined;

  const session = () => {
    if (!driver) throw new Error('Adapter not connected — call connect() first');
    return driver.session();
  };

  return {
    key: 'memgraph',
    displayName: 'Memgraph Cloud',

    async connect() {
      const { uri, user, password } = config();
      driver = neo4j.driver(uri, neo4j.auth.basic(user, password), { disableLosslessIntegers: true });
      await driver.verifyConnectivity();
    },

    async disconnect() {
      await driver?.close();
    },

    async wipe() {
      const s = session();
      try {
        await s.run('MATCH (n) DETACH DELETE n');
      } finally {
        await s.close();
      }
    },

    async loadBatch(nodes: NodeRow[], edges: EdgeRow[]) {
      const s = session();
      try {
        await s.run(
          'UNWIND $nodes AS row CREATE (p:Person {id: row.id, age: row.age, gender: row.gender, region: row.region})',
          { nodes }
        );
        await s.run(
          'UNWIND $edges AS row MATCH (a:Person {id: row.from}), (b:Person {id: row.to}) CREATE (a)-[:KNOWS]->(b)',
          { edges }
        );
        return { nodesLoaded: nodes.length, edgesLoaded: edges.length };
      } finally {
        await s.close();
      }
    },

    async ensureIndexes(): Promise<IndexInfo[]> {
      const s = session();
      try {
        for (const stmt of ['CREATE INDEX ON :Person(id)', 'CREATE INDEX ON :Person(region)']) {
          try {
            await s.run(stmt);
          } catch (err) {
            if (!(err instanceof Error) || !/already exists|index already/i.test(err.message)) throw err;
          }
        }
        return [
          { property: 'id', present: true },
          { property: 'region', present: true },
        ];
      } finally {
        await s.close();
      }
    },

    async traverse(startId: string, hops: 1 | 2 | 3) {
      const s = session();
      try {
        const result = await s.run(
          `MATCH (start:Person {id: $startId})-[:KNOWS*1..${hops}]->(reached) RETURN count(DISTINCT reached) AS c`,
          { startId }
        );
        return result.records[0]?.get('c') ?? 0;
      } finally {
        await s.close();
      }
    },

    async pointLookup(id: string) {
      const s = session();
      try {
        const result = await s.run('MATCH (p:Person {id: $id}) RETURN p LIMIT 1', { id });
        return result.records.length > 0;
      } finally {
        await s.close();
      }
    },

    async filteredLookup(region: string) {
      const s = session();
      try {
        const result = await s.run('MATCH (p:Person {region: $region}) RETURN count(p) AS c', { region });
        return result.records[0]?.get('c') ?? 0;
      } finally {
        await s.close();
      }
    },

    async aggregateByRegion() {
      const s = session();
      try {
        const result = await s.run('MATCH (p:Person) RETURN p.region AS region, count(p) AS c');
        const counts: Record<string, number> = {};
        for (const record of result.records) counts[record.get('region')] = record.get('c');
        return counts;
      } finally {
        await s.close();
      }
    },

    async mixedRead() {
      const s = session();
      try {
        await s.run('MATCH (p:Person) RETURN p LIMIT 1 SKIP toInteger(rand() * 1000)');
      } finally {
        await s.close();
      }
    },

    async mixedWrite(seq: number) {
      const s = session();
      try {
        await s.run('CREATE (:Person {id: $id, age: 0, gender: "unknown", region: "synthetic"})', {
          id: `synthetic-${seq}`,
        });
      } finally {
        await s.close();
      }
    },

    async footprint(): Promise<FootprintInfo> {
      return {
        storedBytes: null,
        memoryBytes: null,
        note: 'not observable — Memgraph Cloud trial console does not expose per-instance memory metrics via API',
      };
    },
  };
}

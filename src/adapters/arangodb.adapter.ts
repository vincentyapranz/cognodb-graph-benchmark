import { Database, aql } from 'arangojs';
import { getPlatformConfig } from '../config/env.js';
import type { EdgeRow, FootprintInfo, GraphAdapter, IndexInfo, NodeRow } from './types.js';

function config() {
  const platform = getPlatformConfig().find((c) => c.key === 'arangodb');
  if (!platform?.configured) throw new Error('ArangoDB Oasis is not configured (see .env.example)');
  return {
    url: platform.raw.ARANGODB_URL!,
    user: platform.raw.ARANGODB_USER!,
    password: platform.raw.ARANGODB_PASSWORD!,
    // ARANGODB_DATABASE is intentionally NOT read from platform.raw: Task 1's
    // getPlatformConfig() only populates `raw` with a platform's requiredVars,
    // and ARANGODB_DATABASE is not in arangodb's requiredVars list — so
    // platform.raw.ARANGODB_DATABASE is always undefined. Read process.env
    // directly so a user-set ARANGODB_DATABASE is actually honored.
    database: process.env.ARANGODB_DATABASE ?? 'benchmark',
  };
}

export function createArangodbAdapter(): GraphAdapter {
  let db: InstanceType<typeof Database> | undefined;
  let writeSeq = 0;

  const database = () => {
    if (!db) throw new Error('Adapter not connected — call connect() first');
    return db;
  };

  return {
    key: 'arangodb',
    displayName: 'ArangoDB Oasis',

    async connect() {
      const { url, user, password, database: dbName } = config();
      const system = new Database({ url, auth: { username: user, password } });
      if (!(await system.database(dbName).exists().catch(() => false))) {
        await system.createDatabase(dbName);
      }
      db = new Database({ url, databaseName: dbName, auth: { username: user, password } });
      if (!(await db.collection('persons').exists())) await db.createCollection('persons');
      if (!(await db.collection('knows').exists())) await db.createEdgeCollection('knows');
    },

    async disconnect() {
      db?.close();
    },

    async wipe() {
      await database().collection('persons').truncate();
      await database().collection('knows').truncate();
    },

    async loadBatch(nodes: NodeRow[], edges: EdgeRow[]) {
      const persons = database().collection('persons');
      const knows = database().collection('knows');
      await persons.import(nodes.map((n) => ({ _key: n.id, age: n.age, gender: n.gender, region: n.region })));
      await knows.import(edges.map((e) => ({ _from: `persons/${e.from}`, _to: `persons/${e.to}` })));
      return { nodesLoaded: nodes.length, edgesLoaded: edges.length };
    },

    async ensureIndexes(): Promise<IndexInfo[]> {
      await database().collection('persons').ensureIndex({ type: 'persistent', fields: ['region'] });
      return [
        { property: '_key', present: true },
        { property: 'region', present: true },
      ];
    },

    async traverse(startId: string, hops: 1 | 2 | 3) {
      // uniqueVertices: 'global' matches the Cypher adapters' count(DISTINCT
      // reached) — without it AQL's default (uniqueVertices: 'none') counts
      // every path visit, overcounting whenever a vertex is reachable via more
      // than one path within the hop bound. bfs: true is required alongside
      // uniqueVertices: 'global' (AQL's own restriction: global vertex
      // uniqueness needs breadth-first order to produce correct results).
      const cursor = await database().query(aql`
        FOR v IN 1..${hops} OUTBOUND ${`persons/${startId}`} knows
          OPTIONS { uniqueVertices: 'global', bfs: true }
          COLLECT WITH COUNT INTO c
          RETURN c
      `);
      const [count] = await cursor.all();
      return count ?? 0;
    },

    async pointLookup(id: string) {
      const cursor = await database().query(aql`RETURN DOCUMENT('persons', ${id})`);
      const [doc] = await cursor.all();
      return Boolean(doc);
    },

    async filteredLookup(region: string) {
      const cursor = await database().query(aql`
        FOR p IN persons FILTER p.region == ${region} COLLECT WITH COUNT INTO c RETURN c
      `);
      const [count] = await cursor.all();
      return count ?? 0;
    },

    async aggregateByRegion() {
      const cursor = await database().query(aql`
        FOR p IN persons COLLECT region = p.region WITH COUNT INTO c RETURN { region, c }
      `);
      const rows: { region: string; c: number }[] = await cursor.all();
      const counts: Record<string, number> = {};
      for (const row of rows) counts[row.region] = row.c;
      return counts;
    },

    async mixedRead() {
      // Matches the Cypher trio's "randomized single-row read over up to
      // ~1000 rows" intent (SKIP toInteger(rand()*1000) LIMIT 1): AQL's
      // LIMIT clause accepts a bind-parameter offset (`LIMIT offset, count`),
      // so we compute a random offset client-side and use it the same way.
      const skip = Math.floor(Math.random() * 1000);
      const cursor = await database().query(aql`FOR p IN persons LIMIT ${skip}, 1 RETURN p`);
      await cursor.all();
    },

    async mixedWrite() {
      writeSeq += 1;
      await database().collection('persons').save({ _key: `synthetic-${writeSeq}`, age: 0, gender: 'unknown', region: 'synthetic' });
    },

    async footprint(): Promise<FootprintInfo> {
      return {
        storedBytes: null,
        memoryBytes: null,
        note: 'not observable — ArangoDB Oasis trial console does not expose per-database storage metrics via API',
      };
    },
  };
}

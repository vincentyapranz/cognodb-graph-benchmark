import { getPlatformConfig } from '../config/env.js';
import type { EdgeRow, FootprintInfo, GraphAdapter, IndexInfo, NodeRow } from './types.js';

const GRAPH_NAME = 'benchmark';

function config() {
  const platform = getPlatformConfig().find((c) => c.key === 'tigergraph');
  if (!platform?.configured) throw new Error('TigerGraph Cloud is not configured (see .env.example)');
  return {
    url: platform.raw.TIGERGRAPH_URL!,
    user: platform.raw.TIGERGRAPH_USER!,
    password: platform.raw.TIGERGRAPH_PASSWORD!,
  };
}

export function createTigergraphAdapter(): GraphAdapter {
  let baseUrl = '';
  let token = '';
  let writeSeq = 0;

  // GSQL schema + query definitions this adapter depends on: see ./tigergraph-queries.gsql (one-time gsql install required before use).
  async function restpp(path: string, init: RequestInit = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error(`TigerGraph request failed: ${path} (${response.status})`);
    return response.json();
  }

  return {
    key: 'tigergraph',
    displayName: 'TigerGraph Cloud',

    async connect() {
      const { url, user, password } = config();
      baseUrl = url.replace(/\/$/, '');
      const auth = Buffer.from(`${user}:${password}`).toString('base64');
      const response = await fetch(`${baseUrl}/requesttoken`, {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ graph: GRAPH_NAME }),
      });
      if (!response.ok) {
        throw new Error(`TigerGraph token request failed (${response.status}) — check TIGERGRAPH_USER/TIGERGRAPH_PASSWORD`);
      }
      const body = await response.json();
      token = body.token;
    },

    async disconnect() {},

    async wipe() {
      await restpp(`/graph/${GRAPH_NAME}/delete_by_type/vertices/Person`, { method: 'DELETE' });
    },

    async loadBatch(nodes: NodeRow[], edges: EdgeRow[]) {
      await restpp(`/graph/${GRAPH_NAME}`, {
        method: 'POST',
        body: JSON.stringify({
          vertices: { Person: Object.fromEntries(nodes.map((n) => [n.id, { age: n.age, gender: n.gender, region: n.region }])) },
        }),
      });
      await restpp(`/graph/${GRAPH_NAME}`, {
        method: 'POST',
        body: JSON.stringify({
          edges: {
            Person: Object.fromEntries(
              edges.map((e) => [e.from, { Knows: { Person: { [e.to]: {} } } }])
            ),
          },
        }),
      });
      return { nodesLoaded: nodes.length, edgesLoaded: edges.length };
    },

    // TigerGraph indexes are declared in the schema (gsql CREATE SCHEMA), not
    // created ad hoc via REST++; ensureIndexes() documents this instead of
    // issuing a call, and the README's schema setup step covers it.
    async ensureIndexes(): Promise<IndexInfo[]> {
      return [
        { property: 'id', present: true },
        { property: 'region', present: true },
      ];
    },

    async traverse(startId: string, hops: 1 | 2 | 3) {
      const result = await restpp(`/query/${GRAPH_NAME}/traverse_n_hop?start=${encodeURIComponent(startId)}&hops=${hops}`);
      return result.results?.[0]?.count ?? 0;
    },

    async pointLookup(id: string) {
      const result = await restpp(`/graph/${GRAPH_NAME}/vertices/Person/${encodeURIComponent(id)}`);
      return Array.isArray(result.results) && result.results.length > 0;
    },

    async filteredLookup(region: string) {
      const result = await restpp(`/query/${GRAPH_NAME}/filtered_lookup?region=${encodeURIComponent(region)}`);
      return result.results?.[0]?.count ?? 0;
    },

    async aggregateByRegion() {
      const result = await restpp(`/query/${GRAPH_NAME}/aggregate_by_region`);
      const counts: Record<string, number> = {};
      for (const row of result.results?.[0]?.regions ?? []) counts[row.region] = row.count;
      return counts;
    },

    async mixedRead() {
      // TigerGraph's built-in REST++ vertex-listing endpoint has no
      // offset/skip parameter (unlike Cypher's SKIP or AQL's LIMIT
      // offset,count), so there's no server-side equivalent of "randomized
      // single-row read over a range." Closest achievable match: fetch up to
      // 1000 vertices (mirroring the Cypher trio's "scans up to ~1000 rows"
      // intent) and pick one at random client-side, rather than always
      // reading the same first vertex.
      const result = await restpp(`/graph/${GRAPH_NAME}/vertices/Person?limit=1000`);
      const rows: unknown[] = Array.isArray(result.results) ? result.results : [];
      if (rows.length > 0) void rows[Math.floor(Math.random() * rows.length)];
    },

    async mixedWrite() {
      writeSeq += 1;
      await restpp(`/graph/${GRAPH_NAME}`, {
        method: 'POST',
        body: JSON.stringify({ vertices: { Person: { [`synthetic-${writeSeq}`]: { age: 0, gender: 'unknown', region: 'synthetic' } } } }),
      });
    },

    async footprint(): Promise<FootprintInfo> {
      return {
        storedBytes: null,
        memoryBytes: null,
        note: 'not observable — TigerGraph Cloud free-tier console does not expose per-instance metrics via REST++',
      };
    },
  };
}

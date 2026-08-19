import 'dotenv/config';

export interface PlatformCredentials {
  key: 'cognodb' | 'neo4j' | 'memgraph' | 'arangodb' | 'tigergraph';
  displayName: string;
  configured: boolean;
  raw: Record<string, string | undefined>;
}

interface PlatformSpec {
  key: PlatformCredentials['key'];
  displayName: string;
  requiredVars: string[];
}

const PLATFORM_SPECS: PlatformSpec[] = [
  { key: 'cognodb', displayName: 'CognoDB Cloud', requiredVars: ['COGNODB_URI', 'COGNODB_USER', 'COGNODB_PASSWORD'] },
  { key: 'neo4j', displayName: 'Neo4j AuraDB Free', requiredVars: ['NEO4J_URI', 'NEO4J_USER', 'NEO4J_PASSWORD'] },
  { key: 'memgraph', displayName: 'Memgraph Cloud', requiredVars: ['MEMGRAPH_URI', 'MEMGRAPH_USER', 'MEMGRAPH_PASSWORD'] },
  { key: 'arangodb', displayName: 'ArangoDB Oasis', requiredVars: ['ARANGODB_URL', 'ARANGODB_USER', 'ARANGODB_PASSWORD'] },
  { key: 'tigergraph', displayName: 'TigerGraph Cloud', requiredVars: ['TIGERGRAPH_URL', 'TIGERGRAPH_USER', 'TIGERGRAPH_PASSWORD'] },
];

export function getPlatformConfig(): PlatformCredentials[] {
  return PLATFORM_SPECS.map((spec) => {
    const raw: Record<string, string | undefined> = {};
    for (const varName of spec.requiredVars) {
      raw[varName] = process.env[varName];
    }
    const configured = spec.requiredVars.every((varName) => Boolean(process.env[varName]));
    return { key: spec.key, displayName: spec.displayName, configured, raw };
  });
}

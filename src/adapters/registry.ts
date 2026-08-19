import { getPlatformConfig } from '../config/env.js';
import type { GraphAdapter } from './types.js';
import { createCognodbAdapter } from './cognodb.adapter.js';
import { createNeo4jAdapter } from './neo4j.adapter.js';
import { createMemgraphAdapter } from './memgraph.adapter.js';
import { createArangodbAdapter } from './arangodb.adapter.js';
import { createTigergraphAdapter } from './tigergraph.adapter.js';

type Factory = () => GraphAdapter;

const FACTORIES: Record<string, Factory> = {
  cognodb: createCognodbAdapter,
  neo4j: createNeo4jAdapter,
  memgraph: createMemgraphAdapter,
  arangodb: createArangodbAdapter,
  tigergraph: createTigergraphAdapter,
};

export function getAdapter(key: string): GraphAdapter {
  const factory = FACTORIES[key];
  if (!factory) throw new Error(`Unknown adapter key: ${key}`);
  return factory();
}

export function listConfiguredAdapters(): GraphAdapter[] {
  return getPlatformConfig()
    .filter((c) => c.configured && c.key in FACTORIES)
    .map((c) => getAdapter(c.key));
}

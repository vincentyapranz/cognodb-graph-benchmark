import { describe, expect, it, vi, beforeEach } from 'vitest';

const queryMock = vi.fn();
const collectionMock = {
  import: vi.fn(),
  ensureIndex: vi.fn(),
  truncate: vi.fn(),
  exists: vi.fn().mockResolvedValue(true),
};
const dbMock = {
  collection: vi.fn(() => collectionMock),
  query: queryMock,
  createCollection: vi.fn(),
  createEdgeCollection: vi.fn(),
  exists: vi.fn().mockResolvedValue(true),
  database: vi.fn(() => dbMock),
  createDatabase: vi.fn(),
};

vi.mock('arangojs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('arangojs')>();
  return {
    ...actual,
    Database: vi.fn(() => dbMock),
  };
});

process.env.ARANGODB_URL = 'https://test:8529';
process.env.ARANGODB_USER = 'root';
process.env.ARANGODB_PASSWORD = 'secret';
process.env.ARANGODB_DATABASE = 'benchmark';

const { createArangodbAdapter } = await import('./arangodb.adapter.js');

describe('createArangodbAdapter', () => {
  beforeEach(() => {
    queryMock.mockReset();
    queryMock.mockResolvedValue({ all: async () => [] });
  });

  it('exposes the expected key and display name', () => {
    const adapter = createArangodbAdapter();
    expect(adapter.key).toBe('arangodb');
    expect(adapter.displayName).toBe('ArangoDB Oasis');
  });

  it('runs a bind-variable AQL query on filteredLookup, not string interpolation', async () => {
    const adapter = createArangodbAdapter();
    await adapter.connect();
    await adapter.filteredLookup('r1');
    // arangojs's db.query() takes a single AqlQuery object (from the `aql`
    // tagged template) with its own `query`/`bindVars` fields — not two
    // positional (query, bindVars) arguments.
    const [aqlQuery] = queryMock.mock.calls[0];
    expect(aqlQuery.query).not.toMatch(/'r1'/);
    expect(aqlQuery.bindVars).toBeDefined();
  });
});

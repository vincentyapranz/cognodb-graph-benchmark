import { describe, expect, it, vi, beforeEach } from 'vitest';

const runMock = vi.fn();
const sessionMock = { run: runMock, close: vi.fn() };
const driverMock = { session: vi.fn(() => sessionMock), close: vi.fn(), verifyConnectivity: vi.fn() };

vi.mock('neo4j-driver', () => ({
  default: { driver: vi.fn(() => driverMock), auth: { basic: vi.fn() } },
}));

process.env.NEO4J_URI = 'neo4j+s://test';
process.env.NEO4J_USER = 'neo4j';
process.env.NEO4J_PASSWORD = 'secret';

const { createNeo4jAdapter } = await import('./neo4j.adapter.js');

describe('createNeo4jAdapter', () => {
  beforeEach(() => {
    runMock.mockReset();
    runMock.mockResolvedValue({ records: [] });
  });

  it('exposes the expected key and display name', () => {
    const adapter = createNeo4jAdapter();
    expect(adapter.key).toBe('neo4j');
    expect(adapter.displayName).toBe('Neo4j AuraDB Free');
  });

  it('runs parameterized cypher on loadBatch', async () => {
    const adapter = createNeo4jAdapter();
    await adapter.connect();
    await adapter.loadBatch([{ id: '1', age: 30, gender: 'male', region: 'r1' }], []);
    const [, params] = runMock.mock.calls[0];
    expect(params).toBeDefined();
  });
});

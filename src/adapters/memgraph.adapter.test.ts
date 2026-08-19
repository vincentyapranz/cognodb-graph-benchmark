import { describe, expect, it, vi, beforeEach } from 'vitest';

const runMock = vi.fn();
const sessionMock = { run: runMock, close: vi.fn() };
const driverMock = { session: vi.fn(() => sessionMock), close: vi.fn(), verifyConnectivity: vi.fn() };

vi.mock('neo4j-driver', () => ({
  default: { driver: vi.fn(() => driverMock), auth: { basic: vi.fn() } },
}));

process.env.MEMGRAPH_URI = 'bolt+s://test';
process.env.MEMGRAPH_USER = 'memgraph';
process.env.MEMGRAPH_PASSWORD = 'secret';

const { createMemgraphAdapter } = await import('./memgraph.adapter.js');

describe('createMemgraphAdapter', () => {
  beforeEach(() => {
    runMock.mockReset();
    runMock.mockResolvedValue({ records: [] });
  });

  it('exposes the expected key and display name', () => {
    const adapter = createMemgraphAdapter();
    expect(adapter.key).toBe('memgraph');
    expect(adapter.displayName).toBe('Memgraph Cloud');
  });

  it('runs parameterized cypher on loadBatch', async () => {
    const adapter = createMemgraphAdapter();
    await adapter.connect();
    await adapter.loadBatch([{ id: '1', age: 30, gender: 'male', region: 'r1' }], []);
    const [, params] = runMock.mock.calls[0];
    expect(params).toBeDefined();
  });
});

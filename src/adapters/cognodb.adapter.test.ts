import { describe, expect, it, vi, beforeEach } from 'vitest';

const runMock = vi.fn();
const sessionMock = { run: runMock, close: vi.fn() };
const driverMock = { session: vi.fn(() => sessionMock), close: vi.fn(), verifyConnectivity: vi.fn() };

vi.mock('neo4j-driver', () => ({
  default: { driver: vi.fn(() => driverMock), auth: { basic: vi.fn() } },
}));

process.env.COGNODB_URI = 'bolt+s://test';
process.env.COGNODB_USER = 'cognodb';
process.env.COGNODB_PASSWORD = 'secret';

const { createCognodbAdapter } = await import('./cognodb.adapter.js');

describe('createCognodbAdapter', () => {
  beforeEach(() => {
    runMock.mockReset();
    runMock.mockResolvedValue({ records: [] });
  });

  it('exposes the expected key and display name', () => {
    const adapter = createCognodbAdapter();
    expect(adapter.key).toBe('cognodb');
    expect(adapter.displayName).toBe('CognoDB Cloud');
  });

  it('runs a parameterized MATCH/CREATE cypher on loadBatch, not string concatenation', async () => {
    const adapter = createCognodbAdapter();
    await adapter.connect();
    await adapter.loadBatch(
      [{ id: '1', age: 30, gender: 'male', region: 'r1' }],
      [{ from: '1', to: '2' }]
    );
    const [cypher, params] = runMock.mock.calls[0];
    expect(cypher).not.toMatch(/'1'/); // no interpolated literal
    expect(params).toBeDefined();
  });

  it('returns a not-observable footprint honestly (CognoDB free tier exposes no metrics API)', async () => {
    const adapter = createCognodbAdapter();
    const footprint = await adapter.footprint();
    expect(footprint.storedBytes).toBeNull();
    expect(footprint.note).toMatch(/not observable/i);
  });
});

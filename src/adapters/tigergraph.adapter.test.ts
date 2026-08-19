import { describe, expect, it, vi, beforeEach } from 'vitest';

process.env.TIGERGRAPH_URL = 'https://test.i.tgcloud.io';
process.env.TIGERGRAPH_USER = 'tigergraph';
process.env.TIGERGRAPH_PASSWORD = 'secret';

const { createTigergraphAdapter } = await import('./tigergraph.adapter.js');

describe('createTigergraphAdapter', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ token: 'test-token', results: [] }),
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  it('exposes the expected key and display name', () => {
    const adapter = createTigergraphAdapter();
    expect(adapter.key).toBe('tigergraph');
    expect(adapter.displayName).toBe('TigerGraph Cloud');
  });

  it('sends basic auth to request a token on connect()', async () => {
    const adapter = createTigergraphAdapter();
    await adapter.connect();
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/requesttoken/i);
    expect(options?.method).toBe('POST');
  });

  it('sends the bearer token on subsequent requests', async () => {
    const adapter = createTigergraphAdapter();
    await adapter.connect();
    fetchMock.mockClear();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ results: [{ id: '1' }] }) });
    await adapter.pointLookup('1');
    const [, options] = fetchMock.mock.calls[0];
    expect(options?.headers?.Authorization).toBe('Bearer test-token');
  });
});

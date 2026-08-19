import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { getAdapter, listConfiguredAdapters } from './registry.js';

describe('registry', () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    for (const key of Object.keys(process.env)) {
      if (/^(COGNODB|NEO4J|MEMGRAPH|ARANGODB|TIGERGRAPH)_/.test(key)) delete process.env[key];
    }
  });

  afterEach(() => {
    process.env = { ...savedEnv };
  });

  it('throws for an unknown adapter key', () => {
    expect(() => getAdapter('doesnotexist')).toThrow('Unknown adapter key: doesnotexist');
  });

  it('returns an empty list when no platform is configured', () => {
    expect(listConfiguredAdapters()).toEqual([]);
  });

  it('includes cognodb once its env vars are set', () => {
    process.env.COGNODB_URI = 'bolt+s://x';
    process.env.COGNODB_USER = 'cognodb';
    process.env.COGNODB_PASSWORD = 'secret';
    const keys = listConfiguredAdapters().map((a) => a.key);
    expect(keys).toContain('cognodb');
  });
});

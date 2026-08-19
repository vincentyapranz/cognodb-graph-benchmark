// src/config/env.test.ts
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { getPlatformConfig } from './env.js';

describe('getPlatformConfig', () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    for (const key of Object.keys(process.env)) {
      if (key.startsWith('COGNODB_') || key.startsWith('NEO4J_') || key.startsWith('MEMGRAPH_') || key.startsWith('ARANGODB_') || key.startsWith('TIGERGRAPH_')) {
        delete process.env[key];
      }
    }
  });

  afterEach(() => {
    process.env = { ...savedEnv };
  });

  it('marks a platform unconfigured when required vars are missing', () => {
    const configs = getPlatformConfig();
    const cognodb = configs.find((c) => c.key === 'cognodb');
    expect(cognodb?.configured).toBe(false);
  });

  it('marks a platform configured once all its required vars are set', () => {
    process.env.COGNODB_URI = 'bolt+s://x';
    process.env.COGNODB_USER = 'cognodb';
    process.env.COGNODB_PASSWORD = 'secret';

    const configs = getPlatformConfig();
    const cognodb = configs.find((c) => c.key === 'cognodb');
    expect(cognodb?.configured).toBe(true);
  });

  it('returns exactly the five expected platform keys', () => {
    const configs = getPlatformConfig();
    expect(configs.map((c) => c.key).sort()).toEqual(
      ['arangodb', 'cognodb', 'memgraph', 'neo4j', 'tigergraph'].sort()
    );
  });
});

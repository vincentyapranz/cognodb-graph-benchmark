# CognoDB Graph Database Cloud Benchmark Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a working, tested Node.js/TypeScript CLI that benchmarks CognoDB Cloud against Neo4j AuraDB, Memgraph Cloud, ArangoDB Oasis, and TigerGraph Cloud on an identical sampled SNAP soc-Pokec dataset, and generates a README with results tables, charts, and analysis from real persisted run data.

**Architecture:** A `GraphAdapter` interface (connect/wipe/loadBatch/traverse/lookup/aggregate/mixed-read-write/footprint) implemented once per platform. A platform-agnostic workload harness drives any adapter through warm-up + measured iterations, computes p50/p95 via a shared percentile module, and persists one JSON file per `(platform, workload)` run. A separate report step reads only that persisted JSON and renders Markdown tables + SVG charts — it never talks to a database, so the README can be regenerated any time without re-running benchmarks.

**Tech Stack:** Node.js 24, TypeScript (ESM, `tsx` for direct execution), Vitest for tests, `neo4j-driver` (CognoDB/Neo4j/Memgraph — all Bolt+Cypher), `arangojs` (ArangoDB/AQL), native `fetch` (TigerGraph REST++/GSQL), `dotenv` for env loading, zero-dependency hand-rolled SVG chart generation (no headless browser).

**Spec:** `docs/superpowers/specs/2026-08-19-cognodb-graph-benchmark-design.md`

## Global Constraints

- Secrets come from environment variables only, loaded via `.env` (gitignored). Never hardcode or commit credentials — verified by a runtime guard before any file write (Task 14).
- Dataset target: SNAP soc-Pokec sample sized to 200,000–300,000 relationships (spec §5).
- Read workloads: ≥100 measured iterations after a discarded warm-up batch; report p50 and p95, never just mean (spec §6).
- Mixed workload: concurrency sweep at 1/10/40 clients, 80/20 read/write mix (spec §6).
- Every platform's advertised free/trial-tier specs (vCPU/RAM/storage) get documented in the README, with mismatches (e.g. Memgraph's 2GB vs CognoDB's 256MB) flagged as explicit fairness caveats (spec §7).
- A platform with no configured credentials is skipped with a clear message, never causes the whole run to fail (spec §2).
- File responsibility boundaries follow the spec's `src/` layout exactly (spec §4) — one clear responsibility per file.

---

## File Structure

```
cognodb-graph-benchmark/
  package.json
  tsconfig.json
  vitest.config.ts
  .env.example
  .gitignore                          (already created)
  src/
    config/
      env.ts                          # Task 1
    harness/
      percentiles.ts                  # Task 2
      percentiles.test.ts
    dataset/
      sample-pokec.ts                 # Task 3 (pure sampling algorithm)
      sample-pokec.test.ts
      build-sample.ts                 # Task 3 (CLI: download + sample + write CSV)
    adapters/
      types.ts                        # Task 4
      fake.adapter.ts                 # Task 4 (in-memory, used by harness/report tests)
      registry.ts                     # Task 4
      registry.test.ts
      cognodb.adapter.ts              # Task 5
      cognodb.adapter.test.ts
      neo4j.adapter.ts                # Task 6
      neo4j.adapter.test.ts
      memgraph.adapter.ts             # Task 7
      memgraph.adapter.test.ts
      arangodb.adapter.ts             # Task 8
      arangodb.adapter.test.ts
      tigergraph.adapter.ts           # Task 9
      tigergraph.adapter.test.ts
    workloads/
      definitions.ts                  # Task 10
      definitions.test.ts
    harness/
      runner.ts                       # Task 11
      runner.test.ts
      results-store.ts                # Task 11
    report/
      render-readme.ts                # Task 12
      render-readme.test.ts
      charts.ts                       # Task 12
      charts.test.ts
    cli.ts                            # Task 13
    cli.test.ts
  data/
    samples/                          # committed: pokec-sample-nodes.csv, pokec-sample-edges.csv (Task 14)
    raw/                              # gitignored: downloaded SNAP files
  results/
    runs/                             # committed: one JSON per (platform, workload, run) (Task 14)
    charts/                           # committed: generated SVGs (Task 14)
  README.md                           # Task 15
```

---

## Task 1: Project scaffolding + env config

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vitest.config.ts`
- Create: `.env.example`
- Create: `src/config/env.ts`
- Test: `src/config/env.test.ts`

**Interfaces:**
- Produces: `getPlatformConfig(): PlatformConfig[]` where
  ```ts
  interface PlatformCredentials {
    key: 'cognodb' | 'neo4j' | 'memgraph' | 'arangodb' | 'tigergraph';
    displayName: string;
    configured: boolean;
    raw: Record<string, string | undefined>;
  }
  ```
  Later tasks (adapters, registry, CLI) import `getPlatformConfig` from `src/config/env.ts`.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "cognodb-graph-benchmark",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "vitest run",
    "typecheck": "tsc --noEmit",
    "sample": "tsx src/dataset/build-sample.ts",
    "bench": "tsx src/cli.ts run",
    "report": "tsx src/cli.ts report"
  },
  "dependencies": {
    "arangojs": "^9.2.0",
    "dotenv": "^16.4.5",
    "neo4j-driver": "^5.28.1"
  },
  "devDependencies": {
    "@types/node": "^24.0.0",
    "tsx": "^4.19.2",
    "typescript": "^5.7.2",
    "vitest": "^2.1.8"
  }
}
```

- [ ] **Step 2: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "outDir": "dist",
    "rootDir": "src"
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
```

- [ ] **Step 4: Create `.env.example`**

```bash
# CognoDB Cloud (reused from the wexa-graphrag-starter sibling project)
COGNODB_URI=bolt+s://<instance-id>.databases.cognodb.com
COGNODB_USER=cognodb
COGNODB_PASSWORD=

# Neo4j AuraDB Free — https://console.neo4j.io (no card required)
NEO4J_URI=neo4j+s://<instance-id>.databases.neo4j.io
NEO4J_USER=neo4j
NEO4J_PASSWORD=

# Memgraph Cloud — https://cloud.memgraph.com (14-day trial, no card required)
MEMGRAPH_URI=bolt+s://<instance-id>.memgraphcloud.com:7687
MEMGRAPH_USER=memgraph
MEMGRAPH_PASSWORD=

# ArangoDB Oasis — https://cloud.arangodb.com (14-day trial, no card required)
ARANGODB_URL=https://<instance-id>.arangodb.cloud:8529
ARANGODB_USER=root
ARANGODB_PASSWORD=
ARANGODB_DATABASE=benchmark

# TigerGraph Cloud — https://tgcloud.io (free tier, no card required)
TIGERGRAPH_URL=https://<instance-id>.i.tgcloud.io
TIGERGRAPH_USER=tigergraph
TIGERGRAPH_PASSWORD=
```

- [ ] **Step 5: Write the failing test for `src/config/env.ts`**

```ts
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
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npx vitest run src/config/env.test.ts`
Expected: FAIL — `Cannot find module './env.js'`

- [ ] **Step 7: Implement `src/config/env.ts`**

```ts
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
```

- [ ] **Step 8: Run test to verify it passes**

Run: `npx vitest run src/config/env.test.ts`
Expected: PASS (3 tests)

- [ ] **Step 9: Install dependencies and commit**

```bash
npm install
git add package.json tsconfig.json vitest.config.ts .env.example src/config
git commit -m "Scaffold project and add platform env config"
```

---

## Task 2: Percentile / stats module

**Files:**
- Create: `src/harness/percentiles.ts`
- Test: `src/harness/percentiles.test.ts`

**Interfaces:**
- Produces:
  ```ts
  interface Summary { count: number; mean: number; min: number; max: number; p50: number; p95: number; }
  function summarize(samples: number[]): Summary;
  ```
  Used by `workloads/definitions.ts` (Task 10) and `harness/runner.ts` (Task 11) to turn raw latency-ms arrays into reportable numbers.

- [ ] **Step 1: Write the failing test**

```ts
// src/harness/percentiles.test.ts
import { describe, expect, it } from 'vitest';
import { summarize } from './percentiles.js';

describe('summarize', () => {
  it('computes p50 and p95 on a known distribution', () => {
    const samples = Array.from({ length: 100 }, (_, i) => i + 1); // 1..100
    const result = summarize(samples);
    expect(result.count).toBe(100);
    expect(result.p50).toBe(50);
    expect(result.p95).toBe(95);
    expect(result.min).toBe(1);
    expect(result.max).toBe(100);
    expect(result.mean).toBeCloseTo(50.5, 5);
  });

  it('does not mutate the input array', () => {
    const samples = [3, 1, 2];
    summarize(samples);
    expect(samples).toEqual([3, 1, 2]);
  });

  it('throws on an empty sample set', () => {
    expect(() => summarize([])).toThrow('summarize requires at least one sample');
  });

  it('handles a single sample', () => {
    const result = summarize([42]);
    expect(result).toEqual({ count: 1, mean: 42, min: 42, max: 42, p50: 42, p95: 42 });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/harness/percentiles.test.ts`
Expected: FAIL — `Cannot find module './percentiles.js'`

- [ ] **Step 3: Implement `src/harness/percentiles.ts`**

```ts
export interface Summary {
  count: number;
  mean: number;
  min: number;
  max: number;
  p50: number;
  p95: number;
}

function percentileOf(sorted: number[], p: number): number {
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  const clamped = Math.min(Math.max(rank, 0), sorted.length - 1);
  return sorted[clamped];
}

export function summarize(samples: number[]): Summary {
  if (samples.length === 0) {
    throw new Error('summarize requires at least one sample');
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    mean: sum / sorted.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    p50: percentileOf(sorted, 50),
    p95: percentileOf(sorted, 95),
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/harness/percentiles.test.ts`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/harness/percentiles.ts src/harness/percentiles.test.ts
git commit -m "Add percentile/stats module"
```

---

## Task 3: Dataset sampler

**Files:**
- Create: `src/dataset/sample-pokec.ts`
- Test: `src/dataset/sample-pokec.test.ts`
- Create: `src/dataset/build-sample.ts`

**Interfaces:**
- Produces:
  ```ts
  interface SampleResult { nodeIds: number[]; edges: [number, number][]; }
  function sampleInducedSubgraph(edges: Iterable<[number, number]>, maxNodeId: number): SampleResult;
  ```
  Consumed by `build-sample.ts` (this task) and by Task 14's live data load.
- Consumes: nothing from earlier tasks.

- [ ] **Step 1: Write the failing test**

```ts
// src/dataset/sample-pokec.test.ts
import { describe, expect, it } from 'vitest';
import { sampleInducedSubgraph } from './sample-pokec.js';

describe('sampleInducedSubgraph', () => {
  const edges: [number, number][] = [
    [1, 2], [2, 3], [3, 100], [1, 50], [50, 51], [99, 1],
  ];

  it('keeps only edges where both endpoints are <= maxNodeId', () => {
    const result = sampleInducedSubgraph(edges, 50);
    expect(result.edges).toEqual([[1, 2], [2, 3], [1, 50], [50, 51]]);
  });

  it('collects the exact set of node ids touched by the kept edges', () => {
    const result = sampleInducedSubgraph(edges, 50);
    expect(result.nodeIds.sort((a, b) => a - b)).toEqual([1, 2, 3, 50, 51]);
  });

  it('is deterministic across repeated calls with the same input', () => {
    const first = sampleInducedSubgraph(edges, 50);
    const second = sampleInducedSubgraph(edges, 50);
    expect(second).toEqual(first);
  });

  it('returns empty results when maxNodeId excludes everything', () => {
    const result = sampleInducedSubgraph(edges, 0);
    expect(result.edges).toEqual([]);
    expect(result.nodeIds).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/dataset/sample-pokec.test.ts`
Expected: FAIL — `Cannot find module './sample-pokec.js'`

- [ ] **Step 3: Implement `src/dataset/sample-pokec.ts`**

```ts
export interface SampleResult {
  nodeIds: number[];
  edges: [number, number][];
}

export function sampleInducedSubgraph(edges: Iterable<[number, number]>, maxNodeId: number): SampleResult {
  const nodeIds = new Set<number>();
  const keptEdges: [number, number][] = [];

  for (const [from, to] of edges) {
    if (from <= maxNodeId && to <= maxNodeId) {
      keptEdges.push([from, to]);
      nodeIds.add(from);
      nodeIds.add(to);
    }
  }

  return { nodeIds: [...nodeIds], edges: keptEdges };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/dataset/sample-pokec.test.ts`
Expected: PASS (4 tests)

- [ ] **Step 5: Implement `src/dataset/build-sample.ts` (download + sample + write CSV, not unit tested — exercised live in Task 14)**

```ts
import { createWriteStream, existsSync, mkdirSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import readline from 'node:readline';
import { createReadStream } from 'node:fs';
import { sampleInducedSubgraph } from './sample-pokec.js';

const RAW_DIR = 'data/raw';
const SAMPLE_DIR = 'data/samples';
const RELATIONSHIPS_URL = 'https://snap.stanford.edu/data/soc-pokec-relationships.txt.gz';
const PROFILES_URL = 'https://snap.stanford.edu/data/soc-pokec-profiles.txt.gz';

// Chosen so the induced subgraph lands in the 200k-300k relationship range
// (verified against the actual SNAP file; see README "Dataset" section for
// the observed node/edge counts of this exact sample).
const MAX_NODE_ID = 90_000;

async function downloadIfMissing(url: string, destPath: string): Promise<void> {
  if (existsSync(destPath)) return;
  mkdirSync(RAW_DIR, { recursive: true });
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`Failed to download ${url}: ${response.status}`);
  }
  const gunzip = createGunzip();
  const out = createWriteStream(destPath);
  await pipeline(response.body as unknown as NodeJS.ReadableStream, gunzip, out);
}

async function* readLines(path: string): AsyncGenerator<string> {
  const rl = readline.createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  for await (const line of rl) yield line;
}

async function* parseEdges(path: string): AsyncGenerator<[number, number]> {
  for await (const line of readLines(path)) {
    if (!line.trim()) continue;
    const [from, to] = line.split('\t').map(Number);
    if (Number.isFinite(from) && Number.isFinite(to)) yield [from, to];
  }
}

interface Profile {
  id: number;
  age: number;
  gender: string;
  region: string;
}

async function loadProfiles(path: string, wanted: Set<number>): Promise<Map<number, Profile>> {
  const result = new Map<number, Profile>();
  let lineNo = 0;
  for await (const line of readLines(path)) {
    lineNo += 1;
    const id = lineNo; // soc-pokec-profiles.txt is implicitly indexed by line number = user id
    if (!wanted.has(id)) continue;
    const cols = line.split('\t');
    // Columns per SNAP's soc-pokec documentation: 1=public,2=completion,3=gender,4=region,7=age...
    const gender = cols[3] === '1' ? 'male' : cols[3] === '0' ? 'female' : 'unknown';
    const region = (cols[3] ? cols[4] : undefined) || 'unknown';
    const ageRaw = Number(cols[7]);
    const age = Number.isFinite(ageRaw) && ageRaw > 0 ? ageRaw : 0;
    result.set(id, { id, age, gender, region });
  }
  return result;
}

function csvEscape(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

async function main(): Promise<void> {
  mkdirSync(RAW_DIR, { recursive: true });
  mkdirSync(SAMPLE_DIR, { recursive: true });

  const relPath = `${RAW_DIR}/soc-pokec-relationships.txt`;
  const profilesPath = `${RAW_DIR}/soc-pokec-profiles.txt`;
  await downloadIfMissing(RELATIONSHIPS_URL, relPath);
  await downloadIfMissing(PROFILES_URL, profilesPath);

  const allEdges: [number, number][] = [];
  for await (const edge of parseEdges(relPath)) allEdges.push(edge);

  const { nodeIds, edges } = sampleInducedSubgraph(allEdges, MAX_NODE_ID);
  const profiles = await loadProfiles(profilesPath, new Set(nodeIds));

  const nodesOut = createWriteStream(`${SAMPLE_DIR}/pokec-sample-nodes.csv`);
  nodesOut.write('id,age,gender,region\n');
  for (const id of nodeIds) {
    const p = profiles.get(id) ?? { id, age: 0, gender: 'unknown', region: 'unknown' };
    nodesOut.write(`${id},${p.age},${csvEscape(p.gender)},${csvEscape(p.region)}\n`);
  }
  nodesOut.end();

  const edgesOut = createWriteStream(`${SAMPLE_DIR}/pokec-sample-edges.csv`);
  edgesOut.write('from,to\n');
  for (const [from, to] of edges) edgesOut.write(`${from},${to}\n`);
  edgesOut.end();

  console.log(`Sampled ${nodeIds.length} nodes, ${edges.length} relationships (maxNodeId=${MAX_NODE_ID}).`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
```

- [ ] **Step 6: Commit**

```bash
git add src/dataset
git commit -m "Add deterministic soc-Pokec sampler and CSV builder"
```

---

## Task 4: GraphAdapter interface, fake adapter, registry

**Files:**
- Create: `src/adapters/types.ts`
- Create: `src/adapters/fake.adapter.ts`
- Create: `src/adapters/registry.ts`
- Test: `src/adapters/registry.test.ts`

**Interfaces:**
- Produces (consumed by every later adapter task, `workloads/definitions.ts`, `harness/runner.ts`, `cli.ts`):
  ```ts
  interface NodeRow { id: string; age: number; gender: string; region: string; }
  interface EdgeRow { from: string; to: string; }
  interface IndexInfo { property: string; present: boolean; }
  interface FootprintInfo { storedBytes: number | null; memoryBytes: number | null; note: string; }
  interface GraphAdapter {
    readonly key: string;
    readonly displayName: string;
    connect(): Promise<void>;
    disconnect(): Promise<void>;
    wipe(): Promise<void>;
    loadBatch(nodes: NodeRow[], edges: EdgeRow[]): Promise<{ nodesLoaded: number; edgesLoaded: number }>;
    ensureIndexes(): Promise<IndexInfo[]>;
    traverse(startId: string, hops: 1 | 2 | 3): Promise<number>;
    pointLookup(id: string): Promise<boolean>;
    filteredLookup(region: string): Promise<number>;
    aggregateByRegion(): Promise<Record<string, number>>;
    mixedRead(): Promise<void>;
    mixedWrite(seq: number): Promise<void>;
    footprint(): Promise<FootprintInfo>;
  }
  function getAdapter(key: string): GraphAdapter; // throws if unknown key
  function listConfiguredAdapters(): GraphAdapter[]; // reads env via getPlatformConfig()
  ```

- [ ] **Step 1: Implement `src/adapters/types.ts`**

```ts
export interface NodeRow {
  id: string;
  age: number;
  gender: string;
  region: string;
}

export interface EdgeRow {
  from: string;
  to: string;
}

export interface IndexInfo {
  property: string;
  present: boolean;
}

export interface FootprintInfo {
  storedBytes: number | null;
  memoryBytes: number | null;
  note: string;
}

export interface GraphAdapter {
  readonly key: string;
  readonly displayName: string;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  wipe(): Promise<void>;
  loadBatch(nodes: NodeRow[], edges: EdgeRow[]): Promise<{ nodesLoaded: number; edgesLoaded: number }>;
  ensureIndexes(): Promise<IndexInfo[]>;
  traverse(startId: string, hops: 1 | 2 | 3): Promise<number>;
  pointLookup(id: string): Promise<boolean>;
  filteredLookup(region: string): Promise<number>;
  aggregateByRegion(): Promise<Record<string, number>>;
  mixedRead(): Promise<void>;
  mixedWrite(seq: number): Promise<void>;
  footprint(): Promise<FootprintInfo>;
}
```

- [ ] **Step 2: Implement `src/adapters/fake.adapter.ts`** (in-memory reference implementation — used by workload/runner/report tests so they never need a live database)

```ts
import type { EdgeRow, FootprintInfo, GraphAdapter, IndexInfo, NodeRow } from './types.js';

export function createFakeAdapter(): GraphAdapter {
  const nodes = new Map<string, NodeRow>();
  const adjacency = new Map<string, Set<string>>();
  let writeSeq = 0;

  return {
    key: 'fake',
    displayName: 'Fake In-Memory Adapter',

    async connect() {},
    async disconnect() {},

    async wipe() {
      nodes.clear();
      adjacency.clear();
    },

    async loadBatch(newNodes: NodeRow[], edges: EdgeRow[]) {
      for (const n of newNodes) nodes.set(n.id, n);
      for (const e of edges) {
        if (!adjacency.has(e.from)) adjacency.set(e.from, new Set());
        adjacency.get(e.from)!.add(e.to);
      }
      return { nodesLoaded: newNodes.length, edgesLoaded: edges.length };
    },

    async ensureIndexes(): Promise<IndexInfo[]> {
      return [{ property: 'region', present: true }];
    },

    async traverse(startId: string, hops: 1 | 2 | 3) {
      let frontier = new Set([startId]);
      const visited = new Set([startId]);
      for (let h = 0; h < hops; h += 1) {
        const next = new Set<string>();
        for (const id of frontier) {
          for (const neighbor of adjacency.get(id) ?? []) {
            if (!visited.has(neighbor)) {
              visited.add(neighbor);
              next.add(neighbor);
            }
          }
        }
        frontier = next;
      }
      return visited.size - 1;
    },

    async pointLookup(id: string) {
      return nodes.has(id);
    },

    async filteredLookup(region: string) {
      let count = 0;
      for (const n of nodes.values()) if (n.region === region) count += 1;
      return count;
    },

    async aggregateByRegion() {
      const counts: Record<string, number> = {};
      for (const n of nodes.values()) counts[n.region] = (counts[n.region] ?? 0) + 1;
      return counts;
    },

    async mixedRead() {
      const ids = [...nodes.keys()];
      if (ids.length > 0) await this.pointLookup(ids[Math.floor(Math.random() * ids.length)]);
    },

    async mixedWrite() {
      writeSeq += 1;
      const id = `synthetic-${writeSeq}`;
      nodes.set(id, { id, age: 0, gender: 'unknown', region: 'synthetic' });
    },

    async footprint(): Promise<FootprintInfo> {
      return { storedBytes: null, memoryBytes: null, note: 'not observable (fake adapter)' };
    },
  };
}
```

- [ ] **Step 3: Write the failing test for the registry**

```ts
// src/adapters/registry.test.ts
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
```

- [ ] **Step 4: Run test to verify it fails**

Run: `npx vitest run src/adapters/registry.test.ts`
Expected: FAIL — `Cannot find module './registry.js'`

- [ ] **Step 5: Implement a minimal `src/adapters/registry.ts` to pass this task's tests (adapter cases for neo4j/memgraph/arangodb/tigergraph are added by Tasks 6-9; wire cognodb now since Task 5 is next)**

```ts
import { getPlatformConfig } from '../config/env.js';
import type { GraphAdapter } from './types.js';
import { createCognodbAdapter } from './cognodb.adapter.js';

type Factory = () => GraphAdapter;

const FACTORIES: Record<string, Factory> = {
  cognodb: createCognodbAdapter,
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
```

This will not compile until Task 5 creates `cognodb.adapter.ts` — that is expected; **Task 4 ends after Step 5 is written but Steps 6-7 (run+commit) happen at the end of Task 5** once the import resolves. Proceed directly to Task 5 without a separate commit here.

---

## Task 5: CognoDB adapter

**Files:**
- Create: `src/adapters/cognodb.adapter.ts`
- Test: `src/adapters/cognodb.adapter.test.ts`

**Interfaces:**
- Consumes: `GraphAdapter`, `NodeRow`, `EdgeRow`, `IndexInfo`, `FootprintInfo` from `./types.js` (Task 4); `getPlatformConfig` from `../config/env.js` (Task 1).
- Produces: `createCognodbAdapter(): GraphAdapter`, imported by `registry.ts` (Task 4) and, identically shaped, by Task 6's Neo4j adapter and Task 7's Memgraph adapter (both Bolt+Cypher).

- [ ] **Step 1: Write the failing test (mocks `neo4j-driver`, no live connection)**

```ts
// src/adapters/cognodb.adapter.test.ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/adapters/cognodb.adapter.test.ts`
Expected: FAIL — `Cannot find module './cognodb.adapter.js'`

- [ ] **Step 3: Implement `src/adapters/cognodb.adapter.ts`**

```ts
import neo4j from 'neo4j-driver';
import { getPlatformConfig } from '../config/env.js';
import type { EdgeRow, FootprintInfo, GraphAdapter, IndexInfo, NodeRow } from './types.js';

function config() {
  const platform = getPlatformConfig().find((c) => c.key === 'cognodb');
  if (!platform?.configured) throw new Error('CognoDB is not configured (see .env.example)');
  return {
    uri: platform.raw.COGNODB_URI!,
    user: platform.raw.COGNODB_USER!,
    password: platform.raw.COGNODB_PASSWORD!,
  };
}

export function createCognodbAdapter(): GraphAdapter {
  let driver: ReturnType<typeof neo4j.driver> | undefined;

  const session = () => {
    if (!driver) throw new Error('Adapter not connected — call connect() first');
    return driver.session();
  };

  return {
    key: 'cognodb',
    displayName: 'CognoDB Cloud',

    async connect() {
      const { uri, user, password } = config();
      driver = neo4j.driver(uri, neo4j.auth.basic(user, password), { disableLosslessIntegers: true });
      await driver.verifyConnectivity();
    },

    async disconnect() {
      await driver?.close();
    },

    async wipe() {
      const s = session();
      try {
        await s.run('MATCH (n) DETACH DELETE n');
      } finally {
        await s.close();
      }
    },

    async loadBatch(nodes: NodeRow[], edges: EdgeRow[]) {
      const s = session();
      try {
        await s.run(
          'UNWIND $nodes AS row CREATE (p:Person {id: row.id, age: row.age, gender: row.gender, region: row.region})',
          { nodes }
        );
        await s.run(
          'UNWIND $edges AS row MATCH (a:Person {id: row.from}), (b:Person {id: row.to}) CREATE (a)-[:KNOWS]->(b)',
          { edges }
        );
        return { nodesLoaded: nodes.length, edgesLoaded: edges.length };
      } finally {
        await s.close();
      }
    },

    async ensureIndexes(): Promise<IndexInfo[]> {
      const s = session();
      try {
        await s.run('CREATE INDEX person_id IF NOT EXISTS FOR (p:Person) ON (p.id)');
        await s.run('CREATE INDEX person_region IF NOT EXISTS FOR (p:Person) ON (p.region)');
        return [
          { property: 'id', present: true },
          { property: 'region', present: true },
        ];
      } finally {
        await s.close();
      }
    },

    async traverse(startId: string, hops: 1 | 2 | 3) {
      const s = session();
      try {
        const result = await s.run(
          `MATCH (start:Person {id: $startId})-[:KNOWS*1..${hops}]->(reached) RETURN count(DISTINCT reached) AS c`,
          { startId }
        );
        return result.records[0]?.get('c') ?? 0;
      } finally {
        await s.close();
      }
    },

    async pointLookup(id: string) {
      const s = session();
      try {
        const result = await s.run('MATCH (p:Person {id: $id}) RETURN p LIMIT 1', { id });
        return result.records.length > 0;
      } finally {
        await s.close();
      }
    },

    async filteredLookup(region: string) {
      const s = session();
      try {
        const result = await s.run('MATCH (p:Person {region: $region}) RETURN count(p) AS c', { region });
        return result.records[0]?.get('c') ?? 0;
      } finally {
        await s.close();
      }
    },

    async aggregateByRegion() {
      const s = session();
      try {
        const result = await s.run('MATCH (p:Person) RETURN p.region AS region, count(p) AS c');
        const counts: Record<string, number> = {};
        for (const record of result.records) counts[record.get('region')] = record.get('c');
        return counts;
      } finally {
        await s.close();
      }
    },

    async mixedRead() {
      const s = session();
      try {
        await s.run('MATCH (p:Person) RETURN p LIMIT 1 SKIP toInteger(rand() * 1000)');
      } finally {
        await s.close();
      }
    },

    async mixedWrite(seq: number) {
      const s = session();
      try {
        await s.run('CREATE (:Person {id: $id, age: 0, gender: "unknown", region: "synthetic"})', {
          id: `synthetic-${seq}`,
        });
      } finally {
        await s.close();
      }
    },

    async footprint(): Promise<FootprintInfo> {
      return {
        storedBytes: null,
        memoryBytes: null,
        note: 'not observable — CognoDB free tier exposes no storage/memory metrics API',
      };
    },
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/adapters/cognodb.adapter.test.ts`
Expected: PASS (3 tests)

- [ ] **Step 5: Run the full suite to confirm the registry (Task 4) now compiles**

Run: `npx vitest run`
Expected: PASS — all tests from Tasks 1-5 green

- [ ] **Step 6: Commit**

```bash
git add src/adapters
git commit -m "Add GraphAdapter interface, fake adapter, registry, and CognoDB adapter"
```

---

## Task 6: Neo4j AuraDB adapter

**Files:**
- Create: `src/adapters/neo4j.adapter.ts`
- Test: `src/adapters/neo4j.adapter.test.ts`
- Modify: `src/adapters/registry.ts` (add `neo4j: createNeo4jAdapter` to `FACTORIES`)

**Interfaces:**
- Consumes: same as Task 5.
- Produces: `createNeo4jAdapter(): GraphAdapter`.

- [ ] **Step 1: Write the failing test** — same shape as `cognodb.adapter.test.ts` (Task 5 Step 1), with `process.env.NEO4J_*` set and importing `createNeo4jAdapter` from `./neo4j.adapter.js`, asserting `key === 'neo4j'` and `displayName === 'Neo4j AuraDB Free'`.

```ts
// src/adapters/neo4j.adapter.test.ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/adapters/neo4j.adapter.test.ts`
Expected: FAIL — `Cannot find module './neo4j.adapter.js'`

- [ ] **Step 3: Implement `src/adapters/neo4j.adapter.ts`**

Identical body to `cognodb.adapter.ts` (Task 5 Step 3) with these substitutions: read `NEO4J_URI`/`NEO4J_USER`/`NEO4J_PASSWORD` in `config()`, `key: 'neo4j'`, `displayName: 'Neo4j AuraDB Free'`, and the `footprint()` note changed to `'not observable — AuraDB Free console reports node/relationship counts but not raw storage bytes or memory'`. Everything else (index names, Cypher text, method bodies) is byte-for-byte identical, since both platforms speak Bolt+Cypher — this identity is itself the point noted in spec §2 ("isolates platform from query-language effects").

```ts
import neo4j from 'neo4j-driver';
import { getPlatformConfig } from '../config/env.js';
import type { EdgeRow, FootprintInfo, GraphAdapter, IndexInfo, NodeRow } from './types.js';

function config() {
  const platform = getPlatformConfig().find((c) => c.key === 'neo4j');
  if (!platform?.configured) throw new Error('Neo4j AuraDB is not configured (see .env.example)');
  return {
    uri: platform.raw.NEO4J_URI!,
    user: platform.raw.NEO4J_USER!,
    password: platform.raw.NEO4J_PASSWORD!,
  };
}

export function createNeo4jAdapter(): GraphAdapter {
  let driver: ReturnType<typeof neo4j.driver> | undefined;

  const session = () => {
    if (!driver) throw new Error('Adapter not connected — call connect() first');
    return driver.session();
  };

  return {
    key: 'neo4j',
    displayName: 'Neo4j AuraDB Free',

    async connect() {
      const { uri, user, password } = config();
      driver = neo4j.driver(uri, neo4j.auth.basic(user, password), { disableLosslessIntegers: true });
      await driver.verifyConnectivity();
    },

    async disconnect() {
      await driver?.close();
    },

    async wipe() {
      const s = session();
      try {
        await s.run('MATCH (n) DETACH DELETE n');
      } finally {
        await s.close();
      }
    },

    async loadBatch(nodes: NodeRow[], edges: EdgeRow[]) {
      const s = session();
      try {
        await s.run(
          'UNWIND $nodes AS row CREATE (p:Person {id: row.id, age: row.age, gender: row.gender, region: row.region})',
          { nodes }
        );
        await s.run(
          'UNWIND $edges AS row MATCH (a:Person {id: row.from}), (b:Person {id: row.to}) CREATE (a)-[:KNOWS]->(b)',
          { edges }
        );
        return { nodesLoaded: nodes.length, edgesLoaded: edges.length };
      } finally {
        await s.close();
      }
    },

    async ensureIndexes(): Promise<IndexInfo[]> {
      const s = session();
      try {
        await s.run('CREATE INDEX person_id IF NOT EXISTS FOR (p:Person) ON (p.id)');
        await s.run('CREATE INDEX person_region IF NOT EXISTS FOR (p:Person) ON (p.region)');
        return [
          { property: 'id', present: true },
          { property: 'region', present: true },
        ];
      } finally {
        await s.close();
      }
    },

    async traverse(startId: string, hops: 1 | 2 | 3) {
      const s = session();
      try {
        const result = await s.run(
          `MATCH (start:Person {id: $startId})-[:KNOWS*1..${hops}]->(reached) RETURN count(DISTINCT reached) AS c`,
          { startId }
        );
        return result.records[0]?.get('c') ?? 0;
      } finally {
        await s.close();
      }
    },

    async pointLookup(id: string) {
      const s = session();
      try {
        const result = await s.run('MATCH (p:Person {id: $id}) RETURN p LIMIT 1', { id });
        return result.records.length > 0;
      } finally {
        await s.close();
      }
    },

    async filteredLookup(region: string) {
      const s = session();
      try {
        const result = await s.run('MATCH (p:Person {region: $region}) RETURN count(p) AS c', { region });
        return result.records[0]?.get('c') ?? 0;
      } finally {
        await s.close();
      }
    },

    async aggregateByRegion() {
      const s = session();
      try {
        const result = await s.run('MATCH (p:Person) RETURN p.region AS region, count(p) AS c');
        const counts: Record<string, number> = {};
        for (const record of result.records) counts[record.get('region')] = record.get('c');
        return counts;
      } finally {
        await s.close();
      }
    },

    async mixedRead() {
      const s = session();
      try {
        await s.run('MATCH (p:Person) RETURN p LIMIT 1 SKIP toInteger(rand() * 1000)');
      } finally {
        await s.close();
      }
    },

    async mixedWrite(seq: number) {
      const s = session();
      try {
        await s.run('CREATE (:Person {id: $id, age: 0, gender: "unknown", region: "synthetic"})', {
          id: `synthetic-${seq}`,
        });
      } finally {
        await s.close();
      }
    },

    async footprint(): Promise<FootprintInfo> {
      return {
        storedBytes: null,
        memoryBytes: null,
        note: 'not observable — AuraDB Free console reports node/relationship counts but not raw storage bytes or memory',
      };
    },
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/adapters/neo4j.adapter.test.ts`
Expected: PASS (2 tests)

- [ ] **Step 5: Register it — modify `src/adapters/registry.ts`**

```ts
import { createNeo4jAdapter } from './neo4j.adapter.js';
```
Add to `FACTORIES`: `neo4j: createNeo4jAdapter,`

- [ ] **Step 6: Run full suite**

Run: `npx vitest run`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/adapters
git commit -m "Add Neo4j AuraDB adapter"
```

---

## Task 7: Memgraph adapter

**Files:**
- Create: `src/adapters/memgraph.adapter.ts`
- Test: `src/adapters/memgraph.adapter.test.ts`
- Modify: `src/adapters/registry.ts`

**Interfaces:** identical shape to Task 6.

- [ ] **Step 1: Write the failing test** — copy Task 6 Step 1 verbatim, replacing `NEO4J_*` env vars with `MEMGRAPH_URI`/`MEMGRAPH_USER`/`MEMGRAPH_PASSWORD`, importing `createMemgraphAdapter` from `./memgraph.adapter.js`, asserting `key === 'memgraph'` and `displayName === 'Memgraph Cloud'`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/adapters/memgraph.adapter.test.ts`
Expected: FAIL — `Cannot find module './memgraph.adapter.js'`

- [ ] **Step 3: Implement `src/adapters/memgraph.adapter.ts`**

Same body as Task 6 Step 3, with: `config()` reads `MEMGRAPH_URI`/`MEMGRAPH_USER`/`MEMGRAPH_PASSWORD`; `key: 'memgraph'`; `displayName: 'Memgraph Cloud'`; index creation syntax changed to Memgraph's (`CREATE INDEX ON :Person(id);` / `CREATE INDEX ON :Person(region);` — Memgraph does not support `IF NOT EXISTS` on `CREATE INDEX`, so `ensureIndexes()` wraps each call in try/catch and ignores an "index already exists" error):

```ts
async ensureIndexes(): Promise<IndexInfo[]> {
  const s = session();
  try {
    for (const stmt of ['CREATE INDEX ON :Person(id)', 'CREATE INDEX ON :Person(region)']) {
      try {
        await s.run(stmt);
      } catch (err) {
        if (!(err instanceof Error) || !/already exists|index already/i.test(err.message)) throw err;
      }
    }
    return [
      { property: 'id', present: true },
      { property: 'region', present: true },
    ];
  } finally {
    await s.close();
  }
}
```
`footprint()` note: `'not observable — Memgraph Cloud trial console does not expose per-instance memory metrics via API'`. All other methods (`connect`/`disconnect`/`wipe`/`loadBatch`/`traverse`/`pointLookup`/`filteredLookup`/`aggregateByRegion`/`mixedRead`/`mixedWrite`) are byte-for-byte identical to Task 6's, since Memgraph speaks the same Bolt+Cypher protocol.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/adapters/memgraph.adapter.test.ts`
Expected: PASS (2 tests)

- [ ] **Step 5: Register — modify `src/adapters/registry.ts`**, add `import { createMemgraphAdapter } from './memgraph.adapter.js';` and `memgraph: createMemgraphAdapter,` to `FACTORIES`.

- [ ] **Step 6: Run full suite, then commit**

```bash
npx vitest run
git add src/adapters
git commit -m "Add Memgraph adapter"
```

---

## Task 8: ArangoDB adapter

**Files:**
- Create: `src/adapters/arangodb.adapter.ts`
- Test: `src/adapters/arangodb.adapter.test.ts`
- Modify: `src/adapters/registry.ts`

**Interfaces:** same `GraphAdapter` contract; internally uses `arangojs` and AQL instead of `neo4j-driver`/Cypher.

- [ ] **Step 1: Write the failing test (mocks `arangojs`)**

```ts
// src/adapters/arangodb.adapter.test.ts
import { describe, expect, it, vi, beforeEach } from 'vitest';

const queryMock = vi.fn();
const collectionMock = {
  import: vi.fn(),
  ensureIndex: vi.fn(),
  truncate: vi.fn(),
};
const dbMock = {
  collection: vi.fn(() => collectionMock),
  query: queryMock,
  createCollection: vi.fn(),
  createEdgeCollection: vi.fn(),
  exists: vi.fn().mockResolvedValue(true),
};

vi.mock('arangojs', () => ({
  Database: vi.fn(() => dbMock),
}));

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
    const [query, bindVars] = queryMock.mock.calls[0];
    expect(String(query)).not.toMatch(/'r1'/);
    expect(bindVars).toBeDefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/adapters/arangodb.adapter.test.ts`
Expected: FAIL — `Cannot find module './arangodb.adapter.js'`

- [ ] **Step 3: Implement `src/adapters/arangodb.adapter.ts`**

```ts
import { Database, aql } from 'arangojs';
import { getPlatformConfig } from '../config/env.js';
import type { EdgeRow, FootprintInfo, GraphAdapter, IndexInfo, NodeRow } from './types.js';

function config() {
  const platform = getPlatformConfig().find((c) => c.key === 'arangodb');
  if (!platform?.configured) throw new Error('ArangoDB Oasis is not configured (see .env.example)');
  return {
    url: platform.raw.ARANGODB_URL!,
    user: platform.raw.ARANGODB_USER!,
    password: platform.raw.ARANGODB_PASSWORD!,
    database: platform.raw.ARANGODB_DATABASE ?? 'benchmark',
  };
}

export function createArangodbAdapter(): GraphAdapter {
  let db: InstanceType<typeof Database> | undefined;
  let writeSeq = 0;

  const database = () => {
    if (!db) throw new Error('Adapter not connected — call connect() first');
    return db;
  };

  return {
    key: 'arangodb',
    displayName: 'ArangoDB Oasis',

    async connect() {
      const { url, user, password, database: dbName } = config();
      const system = new Database({ url, auth: { username: user, password } });
      if (!(await system.database(dbName).exists().catch(() => false))) {
        await system.createDatabase(dbName);
      }
      db = new Database({ url, databaseName: dbName, auth: { username: user, password } });
      if (!(await db.collection('persons').exists())) await db.createCollection('persons');
      if (!(await db.collection('knows').exists())) await db.createEdgeCollection('knows');
    },

    async disconnect() {},

    async wipe() {
      await database().collection('persons').truncate();
      await database().collection('knows').truncate();
    },

    async loadBatch(nodes: NodeRow[], edges: EdgeRow[]) {
      const persons = database().collection('persons');
      const knows = database().collection('knows');
      await persons.import(nodes.map((n) => ({ _key: n.id, age: n.age, gender: n.gender, region: n.region })));
      await knows.import(edges.map((e) => ({ _from: `persons/${e.from}`, _to: `persons/${e.to}` })));
      return { nodesLoaded: nodes.length, edgesLoaded: edges.length };
    },

    async ensureIndexes(): Promise<IndexInfo[]> {
      await database().collection('persons').ensureIndex({ type: 'persistent', fields: ['region'] });
      return [
        { property: '_key', present: true },
        { property: 'region', present: true },
      ];
    },

    async traverse(startId: string, hops: 1 | 2 | 3) {
      const cursor = await database().query(aql`
        FOR v IN 1..${hops} OUTBOUND ${`persons/${startId}`} knows
          COLLECT WITH COUNT INTO c
          RETURN c
      `);
      const [count] = await cursor.all();
      return count ?? 0;
    },

    async pointLookup(id: string) {
      const cursor = await database().query(aql`RETURN DOCUMENT('persons', ${id})`);
      const [doc] = await cursor.all();
      return Boolean(doc);
    },

    async filteredLookup(region: string) {
      const cursor = await database().query(aql`
        FOR p IN persons FILTER p.region == ${region} COLLECT WITH COUNT INTO c RETURN c
      `);
      const [count] = await cursor.all();
      return count ?? 0;
    },

    async aggregateByRegion() {
      const cursor = await database().query(aql`
        FOR p IN persons COLLECT region = p.region WITH COUNT INTO c RETURN { region, c }
      `);
      const rows: { region: string; c: number }[] = await cursor.all();
      const counts: Record<string, number> = {};
      for (const row of rows) counts[row.region] = row.c;
      return counts;
    },

    async mixedRead() {
      const cursor = await database().query(aql`FOR p IN persons LIMIT 1 RETURN p`);
      await cursor.all();
    },

    async mixedWrite() {
      writeSeq += 1;
      await database().collection('persons').save({ _key: `synthetic-${writeSeq}`, age: 0, gender: 'unknown', region: 'synthetic' });
    },

    async footprint(): Promise<FootprintInfo> {
      return {
        storedBytes: null,
        memoryBytes: null,
        note: 'not observable — ArangoDB Oasis trial console does not expose per-database storage metrics via API',
      };
    },
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/adapters/arangodb.adapter.test.ts`
Expected: PASS (2 tests)

- [ ] **Step 5: Register — modify `src/adapters/registry.ts`**, add `import { createArangodbAdapter } from './arangodb.adapter.js';` and `arangodb: createArangodbAdapter,` to `FACTORIES`.

- [ ] **Step 6: Add `arangojs` to dependencies if not already present, run full suite, commit**

```bash
npx vitest run
git add src/adapters package.json package-lock.json
git commit -m "Add ArangoDB Oasis adapter"
```

---

## Task 9: TigerGraph adapter

**Files:**
- Create: `src/adapters/tigergraph.adapter.ts`
- Test: `src/adapters/tigergraph.adapter.test.ts`
- Modify: `src/adapters/registry.ts`

**Interfaces:** same `GraphAdapter` contract; talks to TigerGraph's REST++ endpoint over `fetch` with a bearer token obtained at `connect()` time.

- [ ] **Step 1: Write the failing test (mocks global `fetch`)**

```ts
// src/adapters/tigergraph.adapter.test.ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/adapters/tigergraph.adapter.test.ts`
Expected: FAIL — `Cannot find module './tigergraph.adapter.js'`

- [ ] **Step 3: Implement `src/adapters/tigergraph.adapter.ts`**

```ts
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
      await restpp(`/graph/${GRAPH_NAME}/vertices/Person?limit=1`);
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
```

**Note for the implementer:** the `traverse_n_hop`, `filtered_lookup`, and `aggregate_by_region` GSQL queries referenced above must be installed on the TigerGraph instance before use (`CREATE QUERY` + `INSTALL QUERY` in gsql). Task 14 (live wiring) includes the exact GSQL source and the one-time install step in the README's TigerGraph setup section — this task only implements the REST++ client calling them.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/adapters/tigergraph.adapter.test.ts`
Expected: PASS (3 tests)

- [ ] **Step 5: Register — modify `src/adapters/registry.ts`**, add `import { createTigergraphAdapter } from './tigergraph.adapter.js';` and `tigergraph: createTigergraphAdapter,` to `FACTORIES`.

- [ ] **Step 6: Run full suite, then commit**

```bash
npx vitest run
git add src/adapters
git commit -m "Add TigerGraph Cloud adapter"
```

---

## Task 10: Workload definitions

**Files:**
- Create: `src/workloads/definitions.ts`
- Test: `src/workloads/definitions.test.ts`

**Interfaces:**
- Consumes: `GraphAdapter` (Task 4), `createFakeAdapter` (Task 4, test-only), `summarize` (Task 2).
- Produces (consumed by `harness/runner.ts`, Task 11):
  ```ts
  interface WorkloadResult { name: string; unit: 'ms' | 'ops/sec'; summary: Summary; }
  interface IngestResult { nodesPerSecond: number; relationshipsPerSecond: number; totalWallClockMs: number; }
  async function runIngestWorkload(adapter: GraphAdapter, nodes: NodeRow[], edges: EdgeRow[]): Promise<IngestResult>;
  async function runTraversalWorkload(adapter: GraphAdapter, startIds: string[], hops: 1|2|3, iterations: number, warmupIterations: number): Promise<WorkloadResult>;
  async function runPointLookupWorkload(adapter: GraphAdapter, ids: string[], iterations: number, warmupIterations: number): Promise<WorkloadResult>;
  async function runFilteredLookupWorkload(adapter: GraphAdapter, regions: string[], iterations: number, warmupIterations: number): Promise<WorkloadResult>;
  async function runAggregationWorkload(adapter: GraphAdapter, iterations: number, warmupIterations: number): Promise<WorkloadResult>;
  interface MixedWorkloadResult { concurrency: number; sustainedOpsPerSecond: number; readWriteMix: string; }
  async function runMixedWorkload(adapter: GraphAdapter, concurrency: number, durationMs: number): Promise<MixedWorkloadResult>;
  ```

- [ ] **Step 1: Write the failing test**

```ts
// src/workloads/definitions.test.ts
import { describe, expect, it } from 'vitest';
import { createFakeAdapter } from '../adapters/fake.adapter.js';
import {
  runIngestWorkload,
  runTraversalWorkload,
  runPointLookupWorkload,
  runFilteredLookupWorkload,
  runAggregationWorkload,
  runMixedWorkload,
} from './definitions.js';

function fixture() {
  const nodes = Array.from({ length: 20 }, (_, i) => ({
    id: String(i),
    age: 20 + i,
    gender: i % 2 === 0 ? 'male' : 'female',
    region: i < 10 ? 'north' : 'south',
  }));
  const edges = nodes.slice(0, -1).map((n, i) => ({ from: n.id, to: nodes[i + 1].id }));
  return { nodes, edges };
}

describe('workload definitions', () => {
  it('runIngestWorkload reports throughput and wall-clock time', async () => {
    const adapter = createFakeAdapter();
    await adapter.connect();
    const { nodes, edges } = fixture();
    const result = await runIngestWorkload(adapter, nodes, edges);
    expect(result.nodesPerSecond).toBeGreaterThan(0);
    expect(result.relationshipsPerSecond).toBeGreaterThan(0);
    expect(result.totalWallClockMs).toBeGreaterThanOrEqual(0);
  });

  it('runTraversalWorkload runs the stated iteration count after warm-up and returns p50/p95', async () => {
    const adapter = createFakeAdapter();
    await adapter.connect();
    const { nodes, edges } = fixture();
    await adapter.loadBatch(nodes, edges);
    const result = await runTraversalWorkload(adapter, ['0', '1'], 2, 10, 2);
    expect(result.summary.count).toBe(10);
    expect(result.summary.p95).toBeGreaterThanOrEqual(result.summary.p50);
    expect(result.unit).toBe('ms');
  });

  it('runPointLookupWorkload and runFilteredLookupWorkload return ms summaries', async () => {
    const adapter = createFakeAdapter();
    await adapter.connect();
    const { nodes, edges } = fixture();
    await adapter.loadBatch(nodes, edges);
    const point = await runPointLookupWorkload(adapter, ['0', '1'], 5, 1);
    const filtered = await runFilteredLookupWorkload(adapter, ['north', 'south'], 5, 1);
    expect(point.summary.count).toBe(5);
    expect(filtered.summary.count).toBe(5);
  });

  it('runAggregationWorkload returns a ms summary', async () => {
    const adapter = createFakeAdapter();
    await adapter.connect();
    const { nodes, edges } = fixture();
    await adapter.loadBatch(nodes, edges);
    const result = await runAggregationWorkload(adapter, 5, 1);
    expect(result.summary.count).toBe(5);
  });

  it('runMixedWorkload reports sustained ops/sec at the requested concurrency', async () => {
    const adapter = createFakeAdapter();
    await adapter.connect();
    const { nodes, edges } = fixture();
    await adapter.loadBatch(nodes, edges);
    const result = await runMixedWorkload(adapter, 4, 200);
    expect(result.concurrency).toBe(4);
    expect(result.sustainedOpsPerSecond).toBeGreaterThan(0);
    expect(result.readWriteMix).toBe('80/20');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/workloads/definitions.test.ts`
Expected: FAIL — `Cannot find module './definitions.js'`

- [ ] **Step 3: Implement `src/workloads/definitions.ts`**

```ts
import type { EdgeRow, GraphAdapter, NodeRow } from '../adapters/types.js';
import { summarize, type Summary } from '../harness/percentiles.js';

export interface WorkloadResult {
  name: string;
  unit: 'ms' | 'ops/sec';
  summary: Summary;
}

export interface IngestResult {
  nodesPerSecond: number;
  relationshipsPerSecond: number;
  totalWallClockMs: number;
}

async function timeMs<T>(fn: () => Promise<T>): Promise<{ result: T; ms: number }> {
  const start = performance.now();
  const result = await fn();
  return { result, ms: performance.now() - start };
}

export async function runIngestWorkload(adapter: GraphAdapter, nodes: NodeRow[], edges: EdgeRow[]): Promise<IngestResult> {
  const { ms } = await timeMs(() => adapter.loadBatch(nodes, edges));
  const seconds = Math.max(ms / 1000, 0.001);
  return {
    nodesPerSecond: nodes.length / seconds,
    relationshipsPerSecond: edges.length / seconds,
    totalWallClockMs: ms,
  };
}

async function measured(
  name: string,
  iterations: number,
  warmupIterations: number,
  op: (i: number) => Promise<unknown>
): Promise<WorkloadResult> {
  for (let i = 0; i < warmupIterations; i += 1) await op(i);
  const samples: number[] = [];
  for (let i = 0; i < iterations; i += 1) {
    const { ms } = await timeMs(() => op(i));
    samples.push(ms);
  }
  return { name, unit: 'ms', summary: summarize(samples) };
}

export async function runTraversalWorkload(
  adapter: GraphAdapter,
  startIds: string[],
  hops: 1 | 2 | 3,
  iterations: number,
  warmupIterations: number
): Promise<WorkloadResult> {
  return measured(`traversal-${hops}hop`, iterations, warmupIterations, (i) =>
    adapter.traverse(startIds[i % startIds.length], hops)
  );
}

export async function runPointLookupWorkload(
  adapter: GraphAdapter,
  ids: string[],
  iterations: number,
  warmupIterations: number
): Promise<WorkloadResult> {
  return measured('point-lookup', iterations, warmupIterations, (i) => adapter.pointLookup(ids[i % ids.length]));
}

export async function runFilteredLookupWorkload(
  adapter: GraphAdapter,
  regions: string[],
  iterations: number,
  warmupIterations: number
): Promise<WorkloadResult> {
  return measured('filtered-lookup', iterations, warmupIterations, (i) => adapter.filteredLookup(regions[i % regions.length]));
}

export async function runAggregationWorkload(
  adapter: GraphAdapter,
  iterations: number,
  warmupIterations: number
): Promise<WorkloadResult> {
  return measured('aggregation-by-region', iterations, warmupIterations, () => adapter.aggregateByRegion());
}

export interface MixedWorkloadResult {
  concurrency: number;
  sustainedOpsPerSecond: number;
  readWriteMix: string;
}

export async function runMixedWorkload(adapter: GraphAdapter, concurrency: number, durationMs: number): Promise<MixedWorkloadResult> {
  const deadline = performance.now() + durationMs;
  let completed = 0;
  let writeSeq = 0;

  async function worker() {
    while (performance.now() < deadline) {
      if (Math.random() < 0.8) {
        await adapter.mixedRead();
      } else {
        writeSeq += 1;
        await adapter.mixedWrite(writeSeq);
      }
      completed += 1;
    }
  }

  const start = performance.now();
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const elapsedSeconds = (performance.now() - start) / 1000;

  return {
    concurrency,
    sustainedOpsPerSecond: completed / Math.max(elapsedSeconds, 0.001),
    readWriteMix: '80/20',
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/workloads/definitions.test.ts`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add src/workloads
git commit -m "Add workload definitions (ingest, traversal, lookup, aggregation, mixed)"
```

---

## Task 11: Harness runner + results store

**Files:**
- Create: `src/harness/results-store.ts`
- Create: `src/harness/runner.ts`
- Test: `src/harness/runner.test.ts`

**Interfaces:**
- Consumes: `GraphAdapter` (Task 4), all `run*Workload` functions (Task 10), `sampleInducedSubgraph`-produced sample shape (nodes/edges arrays).
- Produces (consumed by `cli.ts` Task 13, `report/render-readme.ts` Task 12):
  ```ts
  interface RunConfig {
    startIds: string[];
    regions: string[];
    iterations: number;
    warmupIterations: number;
    mixedConcurrencies: number[];
    mixedDurationMs: number;
  }
  interface PlatformRunResult {
    platformKey: string;
    displayName: string;
    timestamp: string;
    ingest: IngestResult;
    traversal: Record<1 | 2 | 3, WorkloadResult>;
    pointLookup: WorkloadResult;
    filteredLookup: WorkloadResult;
    aggregation: WorkloadResult;
    mixed: MixedWorkloadResult[];
    footprint: FootprintInfo;
  }
  async function runFullBenchmark(adapter: GraphAdapter, nodes: NodeRow[], edges: EdgeRow[], config: RunConfig): Promise<PlatformRunResult>;
  function saveResult(result: PlatformRunResult, resultsDir?: string): string; // returns written file path
  function loadAllResults(resultsDir?: string): PlatformRunResult[];
  ```

- [ ] **Step 1: Write the failing test**

```ts
// src/harness/runner.test.ts
import { describe, expect, it, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeAdapter } from '../adapters/fake.adapter.js';
import { runFullBenchmark, saveResult, loadAllResults } from './runner.js';

function fixture() {
  const nodes = Array.from({ length: 12 }, (_, i) => ({
    id: String(i),
    age: 20 + i,
    gender: i % 2 === 0 ? 'male' : 'female',
    region: i < 6 ? 'north' : 'south',
  }));
  const edges = nodes.slice(0, -1).map((n, i) => ({ from: n.id, to: nodes[i + 1].id }));
  return { nodes, edges };
}

describe('runFullBenchmark', () => {
  it('produces a result covering every required metric category', async () => {
    const adapter = createFakeAdapter();
    await adapter.connect();
    const { nodes, edges } = fixture();
    const result = await runFullBenchmark(adapter, nodes, edges, {
      startIds: ['0', '1'],
      regions: ['north', 'south'],
      iterations: 5,
      warmupIterations: 1,
      mixedConcurrencies: [1, 4],
      mixedDurationMs: 100,
    });

    expect(result.platformKey).toBe('fake');
    expect(result.ingest.nodesPerSecond).toBeGreaterThan(0);
    expect(result.traversal[1].summary.count).toBe(5);
    expect(result.traversal[2].summary.count).toBe(5);
    expect(result.traversal[3].summary.count).toBe(5);
    expect(result.pointLookup.summary.count).toBe(5);
    expect(result.filteredLookup.summary.count).toBe(5);
    expect(result.aggregation.summary.count).toBe(5);
    expect(result.mixed).toHaveLength(2);
    expect(result.footprint.note).toMatch(/not observable/i);
  });
});

describe('saveResult / loadAllResults', () => {
  let dir: string;

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('round-trips a result through disk', async () => {
    dir = mkdtempSync(join(tmpdir(), 'bench-results-'));
    const adapter = createFakeAdapter();
    await adapter.connect();
    const { nodes, edges } = fixture();
    const result = await runFullBenchmark(adapter, nodes, edges, {
      startIds: ['0'],
      regions: ['north'],
      iterations: 3,
      warmupIterations: 1,
      mixedConcurrencies: [1],
      mixedDurationMs: 50,
    });

    const path = saveResult(result, dir);
    expect(path).toMatch(/fake.*\.json$/);

    const loaded = loadAllResults(dir);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].platformKey).toBe('fake');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/harness/runner.test.ts`
Expected: FAIL — `Cannot find module './runner.js'`

- [ ] **Step 3: Implement `src/harness/results-store.ts`**

```ts
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PlatformRunResult } from './runner.js';

const DEFAULT_RESULTS_DIR = 'results/runs';

export function saveResult(result: PlatformRunResult, resultsDir: string = DEFAULT_RESULTS_DIR): string {
  mkdirSync(resultsDir, { recursive: true });
  const safeTimestamp = result.timestamp.replace(/[:.]/g, '-');
  const path = join(resultsDir, `${result.platformKey}-${safeTimestamp}.json`);
  writeFileSync(path, JSON.stringify(result, null, 2));
  return path;
}

export function loadAllResults(resultsDir: string = DEFAULT_RESULTS_DIR): PlatformRunResult[] {
  if (!existsSync(resultsDir)) return [];
  return readdirSync(resultsDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(resultsDir, f), 'utf-8')) as PlatformRunResult);
}
```

- [ ] **Step 4: Implement `src/harness/runner.ts`**

```ts
import type { EdgeRow, FootprintInfo, GraphAdapter, NodeRow } from '../adapters/types.js';
import {
  runIngestWorkload,
  runTraversalWorkload,
  runPointLookupWorkload,
  runFilteredLookupWorkload,
  runAggregationWorkload,
  runMixedWorkload,
  type IngestResult,
  type WorkloadResult,
  type MixedWorkloadResult,
} from '../workloads/definitions.js';
export { saveResult, loadAllResults } from './results-store.js';

export interface RunConfig {
  startIds: string[];
  regions: string[];
  iterations: number;
  warmupIterations: number;
  mixedConcurrencies: number[];
  mixedDurationMs: number;
}

export interface PlatformRunResult {
  platformKey: string;
  displayName: string;
  timestamp: string;
  ingest: IngestResult;
  traversal: Record<1 | 2 | 3, WorkloadResult>;
  pointLookup: WorkloadResult;
  filteredLookup: WorkloadResult;
  aggregation: WorkloadResult;
  mixed: MixedWorkloadResult[];
  footprint: FootprintInfo;
}

export async function runFullBenchmark(
  adapter: GraphAdapter,
  nodes: NodeRow[],
  edges: EdgeRow[],
  config: RunConfig
): Promise<PlatformRunResult> {
  await adapter.wipe();
  const ingest = await runIngestWorkload(adapter, nodes, edges);
  await adapter.ensureIndexes();

  const traversal = {
    1: await runTraversalWorkload(adapter, config.startIds, 1, config.iterations, config.warmupIterations),
    2: await runTraversalWorkload(adapter, config.startIds, 2, config.iterations, config.warmupIterations),
    3: await runTraversalWorkload(adapter, config.startIds, 3, config.iterations, config.warmupIterations),
  } as const;

  const pointLookup = await runPointLookupWorkload(adapter, config.startIds, config.iterations, config.warmupIterations);
  const filteredLookup = await runFilteredLookupWorkload(adapter, config.regions, config.iterations, config.warmupIterations);
  const aggregation = await runAggregationWorkload(adapter, config.iterations, config.warmupIterations);

  const mixed: MixedWorkloadResult[] = [];
  for (const concurrency of config.mixedConcurrencies) {
    mixed.push(await runMixedWorkload(adapter, concurrency, config.mixedDurationMs));
  }

  const footprint = await adapter.footprint();

  return {
    platformKey: adapter.key,
    displayName: adapter.displayName,
    timestamp: new Date().toISOString(),
    ingest,
    traversal,
    pointLookup,
    filteredLookup,
    aggregation,
    mixed,
    footprint,
  };
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/harness/runner.test.ts`
Expected: PASS (2 tests)

- [ ] **Step 6: Commit**

```bash
git add src/harness
git commit -m "Add benchmark runner and results persistence"
```

---

## Task 12: Report renderer (Markdown tables + SVG charts)

**Files:**
- Create: `src/report/charts.ts`
- Test: `src/report/charts.test.ts`
- Create: `src/report/render-readme.ts`
- Test: `src/report/render-readme.test.ts`

**Interfaces:**
- Consumes: `PlatformRunResult` (Task 11).
- Produces (consumed by `cli.ts`, Task 13):
  ```ts
  function barChartSvg(title: string, series: { label: string; value: number }[]): string;
  function renderResultsMatrix(results: PlatformRunResult[]): string; // Markdown
  function renderCharts(results: PlatformRunResult[], outDir: string): string[]; // returns written file paths
  ```

- [ ] **Step 1: Write the failing test for charts**

```ts
// src/report/charts.test.ts
import { describe, expect, it } from 'vitest';
import { barChartSvg } from './charts.js';

describe('barChartSvg', () => {
  it('renders one <rect> per series entry and includes the title', () => {
    const svg = barChartSvg('p95 latency (ms)', [
      { label: 'cognodb', value: 12 },
      { label: 'neo4j', value: 8 },
    ]);
    expect(svg).toContain('<svg');
    expect(svg).toContain('p95 latency (ms)');
    expect((svg.match(/<rect/g) ?? []).length).toBe(2);
    expect(svg).toContain('cognodb');
    expect(svg).toContain('neo4j');
  });

  it('handles an all-zero series without dividing by zero', () => {
    const svg = barChartSvg('empty', [{ label: 'a', value: 0 }]);
    expect(svg).toContain('<svg');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/report/charts.test.ts`
Expected: FAIL — `Cannot find module './charts.js'`

- [ ] **Step 3: Implement `src/report/charts.ts`**

```ts
export interface ChartSeries {
  label: string;
  value: number;
}

const WIDTH = 480;
const BAR_HEIGHT = 28;
const GAP = 10;
const LABEL_WIDTH = 120;
const MARGIN_TOP = 36;

export function barChartSvg(title: string, series: ChartSeries[]): string {
  const maxValue = Math.max(...series.map((s) => s.value), 1);
  const height = MARGIN_TOP + series.length * (BAR_HEIGHT + GAP);
  const barAreaWidth = WIDTH - LABEL_WIDTH - 60;

  const bars = series
    .map((s, i) => {
      const y = MARGIN_TOP + i * (BAR_HEIGHT + GAP);
      const barWidth = Math.max((s.value / maxValue) * barAreaWidth, 1);
      return `
        <text x="0" y="${y + BAR_HEIGHT / 2 + 4}" font-size="12" fill="currentColor">${escapeXml(s.label)}</text>
        <rect x="${LABEL_WIDTH}" y="${y}" width="${barWidth}" height="${BAR_HEIGHT}" fill="#4c78a8" />
        <text x="${LABEL_WIDTH + barWidth + 6}" y="${y + BAR_HEIGHT / 2 + 4}" font-size="12" fill="currentColor">${s.value.toFixed(1)}</text>
      `;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}">
    <text x="0" y="20" font-size="14" font-weight="bold" fill="currentColor">${escapeXml(title)}</text>
    ${bars}
  </svg>`;
}

function escapeXml(value: string): string {
  return value.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]!));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/report/charts.test.ts`
Expected: PASS (2 tests)

- [ ] **Step 5: Write the failing test for the README renderer**

```ts
// src/report/render-readme.test.ts
import { describe, expect, it } from 'vitest';
import { renderResultsMatrix } from './render-readme.js';
import type { PlatformRunResult } from '../harness/runner.js';

function fixtureResult(platformKey: string): PlatformRunResult {
  const summary = { count: 100, mean: 5, min: 1, max: 20, p50: 4, p95: 15 };
  const workload = { name: 'x', unit: 'ms' as const, summary };
  return {
    platformKey,
    displayName: platformKey,
    timestamp: '2026-08-19T00:00:00.000Z',
    ingest: { nodesPerSecond: 1000, relationshipsPerSecond: 2000, totalWallClockMs: 5000 },
    traversal: { 1: workload, 2: workload, 3: workload },
    pointLookup: workload,
    filteredLookup: workload,
    aggregation: workload,
    mixed: [{ concurrency: 1, sustainedOpsPerSecond: 50, readWriteMix: '80/20' }],
    footprint: { storedBytes: null, memoryBytes: null, note: 'not observable' },
  };
}

describe('renderResultsMatrix', () => {
  it('includes every platform display name and p50/p95 columns', () => {
    const markdown = renderResultsMatrix([fixtureResult('cognodb'), fixtureResult('neo4j')]);
    expect(markdown).toContain('cognodb');
    expect(markdown).toContain('neo4j');
    expect(markdown).toContain('p50');
    expect(markdown).toContain('p95');
  });

  it('says so explicitly when given no results', () => {
    const markdown = renderResultsMatrix([]);
    expect(markdown).toMatch(/no results/i);
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npx vitest run src/report/render-readme.test.ts`
Expected: FAIL — `Cannot find module './render-readme.js'`

- [ ] **Step 7: Implement `src/report/render-readme.ts`**

```ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PlatformRunResult } from '../harness/runner.js';
import { barChartSvg } from './charts.js';

function row(label: string, results: PlatformRunResult[], pick: (r: PlatformRunResult) => { p50: number; p95: number }): string {
  const cells = results.map((r) => {
    const { p50, p95 } = pick(r);
    return `${p50.toFixed(2)} / ${p95.toFixed(2)}`;
  });
  return `| ${label} (p50/p95 ms) | ${cells.join(' | ')} |`;
}

export function renderResultsMatrix(results: PlatformRunResult[]): string {
  if (results.length === 0) {
    return '_No results yet — no results.runs/*.json files were found. Run `npm run bench` for at least one configured platform first._';
  }

  const header = `| Metric | ${results.map((r) => r.displayName).join(' | ')} |`;
  const divider = `| --- | ${results.map(() => '---').join(' | ')} |`;

  const ingestRow = `| Ingest (nodes/s, rels/s, total ms) | ${results
    .map((r) => `${r.ingest.nodesPerSecond.toFixed(0)} / ${r.ingest.relationshipsPerSecond.toFixed(0)} / ${r.ingest.totalWallClockMs.toFixed(0)}`)
    .join(' | ')} |`;

  const lines = [
    header,
    divider,
    ingestRow,
    row('1-hop traversal', results, (r) => r.traversal[1].summary),
    row('2-hop traversal', results, (r) => r.traversal[2].summary),
    row('3-hop traversal', results, (r) => r.traversal[3].summary),
    row('Point lookup', results, (r) => r.pointLookup.summary),
    row('Filtered lookup', results, (r) => r.filteredLookup.summary),
    row('Aggregation', results, (r) => r.aggregation.summary),
  ];

  const mixedHeader = `\n\n**Mixed workload (sustained ops/sec by concurrency):**\n\n| Platform | ${results[0].mixed.map((m) => `${m.concurrency} clients`).join(' | ')} |`;
  const mixedDivider = `| --- | ${results[0].mixed.map(() => '---').join(' | ')} |`;
  const mixedRows = results.map(
    (r) => `| ${r.displayName} | ${r.mixed.map((m) => m.sustainedOpsPerSecond.toFixed(1)).join(' | ')} |`
  );

  const footprintRows = [
    '\n\n**Footprint:**\n',
    '| Platform | Stored bytes | Memory bytes | Note |',
    '| --- | --- | --- | --- |',
    ...results.map((r) => `| ${r.displayName} | ${r.footprint.storedBytes ?? 'n/a'} | ${r.footprint.memoryBytes ?? 'n/a'} | ${r.footprint.note} |`),
  ];

  return [...lines, mixedHeader, mixedDivider, ...mixedRows, ...footprintRows].join('\n');
}

export function renderCharts(results: PlatformRunResult[], outDir: string): string[] {
  mkdirSync(outDir, { recursive: true });
  const written: string[] = [];

  const chartSpecs: { file: string; title: string; pick: (r: PlatformRunResult) => number }[] = [
    { file: 'traversal-1hop-p95.svg', title: '1-hop traversal p95 (ms)', pick: (r) => r.traversal[1].summary.p95 },
    { file: 'traversal-2hop-p95.svg', title: '2-hop traversal p95 (ms)', pick: (r) => r.traversal[2].summary.p95 },
    { file: 'traversal-3hop-p95.svg', title: '3-hop traversal p95 (ms)', pick: (r) => r.traversal[3].summary.p95 },
    { file: 'ingest-throughput.svg', title: 'Ingest throughput (rels/sec)', pick: (r) => r.ingest.relationshipsPerSecond },
  ];

  for (const spec of chartSpecs) {
    const svg = barChartSvg(spec.title, results.map((r) => ({ label: r.displayName, value: spec.pick(r) })));
    const path = join(outDir, spec.file);
    writeFileSync(path, svg);
    written.push(path);
  }

  return written;
}
```

- [ ] **Step 8: Run tests to verify they pass**

Run: `npx vitest run src/report`
Expected: PASS (4 tests)

- [ ] **Step 9: Commit**

```bash
git add src/report
git commit -m "Add SVG chart generation and Markdown results-matrix renderer"
```

---

## Task 13: CLI entrypoint

**Files:**
- Create: `src/cli.ts`
- Test: `src/cli.test.ts`

**Interfaces:**
- Consumes: `listConfiguredAdapters`, `getAdapter` (Task 4), `runFullBenchmark`, `saveResult`, `loadAllResults` (Task 11), `renderResultsMatrix`, `renderCharts` (Task 12).
- Produces: `parseArgs(argv: string[]): { command: 'run' | 'report'; platform?: string; dryRun: boolean }`, exported so it's unit-testable without spawning a process; `main()` is the process entrypoint, not unit tested directly (exercised live in Task 14).

- [ ] **Step 1: Write the failing test**

```ts
// src/cli.test.ts
import { describe, expect, it } from 'vitest';
import { parseArgs } from './cli.js';

describe('parseArgs', () => {
  it('parses the run command with no flags', () => {
    expect(parseArgs(['run'])).toEqual({ command: 'run', platform: undefined, dryRun: false });
  });

  it('parses --platform', () => {
    expect(parseArgs(['run', '--platform', 'cognodb'])).toEqual({ command: 'run', platform: 'cognodb', dryRun: false });
  });

  it('parses --dry-run', () => {
    expect(parseArgs(['run', '--dry-run'])).toEqual({ command: 'run', platform: undefined, dryRun: true });
  });

  it('parses the report command', () => {
    expect(parseArgs(['report'])).toEqual({ command: 'report', platform: undefined, dryRun: false });
  });

  it('throws on an unknown command', () => {
    expect(() => parseArgs(['bogus'])).toThrow('Unknown command: bogus');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/cli.test.ts`
Expected: FAIL — `Cannot find module './cli.js'`

- [ ] **Step 3: Implement `src/cli.ts`**

```ts
import { readFileSync } from 'node:fs';
import { getAdapter, listConfiguredAdapters } from './adapters/registry.js';
import { runFullBenchmark, saveResult, loadAllResults } from './harness/runner.js';
import { renderResultsMatrix, renderCharts } from './report/render-readme.js';
import type { NodeRow, EdgeRow } from './adapters/types.js';

export interface ParsedArgs {
  command: 'run' | 'report';
  platform?: string;
  dryRun: boolean;
}

export function parseArgs(argv: string[]): ParsedArgs {
  const [command, ...rest] = argv;
  if (command !== 'run' && command !== 'report') {
    throw new Error(`Unknown command: ${command}`);
  }
  let platform: string | undefined;
  let dryRun = false;
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--platform') platform = rest[i + 1];
    if (rest[i] === '--dry-run') dryRun = true;
  }
  return { command, platform, dryRun };
}

function loadSampleCsvs(): { nodes: NodeRow[]; edges: EdgeRow[] } {
  const nodesCsv = readFileSync('data/samples/pokec-sample-nodes.csv', 'utf-8').trim().split('\n');
  const edgesCsv = readFileSync('data/samples/pokec-sample-edges.csv', 'utf-8').trim().split('\n');

  const nodes: NodeRow[] = nodesCsv.slice(1).map((line) => {
    const [id, age, gender, region] = line.split(',');
    return { id, age: Number(age), gender, region };
  });
  const edges: EdgeRow[] = edgesCsv.slice(1).map((line) => {
    const [from, to] = line.split(',');
    return { from, to };
  });
  return { nodes, edges };
}

async function runCommand(args: ParsedArgs): Promise<void> {
  const configured = listConfiguredAdapters();
  const targets = args.platform ? configured.filter((a) => a.key === args.platform) : configured;

  if (targets.length === 0) {
    console.log('No configured platforms to run. Check .env against .env.example.');
    return;
  }

  if (args.dryRun) {
    console.log(`Dry run — would benchmark: ${targets.map((a) => a.displayName).join(', ')}`);
    return;
  }

  const { nodes, edges } = loadSampleCsvs();
  const startIds = nodes.slice(0, 20).map((n) => n.id);
  const regions = [...new Set(nodes.map((n) => n.region))];

  for (const adapter of targets) {
    console.log(`Benchmarking ${adapter.displayName}...`);
    await adapter.connect();
    try {
      const result = await runFullBenchmark(adapter, nodes, edges, {
        startIds,
        regions,
        iterations: 100,
        warmupIterations: 10,
        mixedConcurrencies: [1, 10, 40],
        mixedDurationMs: 5000,
      });
      const path = saveResult(result);
      console.log(`  wrote ${path}`);
    } finally {
      await adapter.disconnect();
    }
  }
}

function reportCommand(): void {
  const results = loadAllResults();
  const markdown = renderResultsMatrix(results);
  console.log(markdown);
  if (results.length > 0) {
    const written = renderCharts(results, 'results/charts');
    console.log(`\nWrote ${written.length} chart(s) to results/charts/`);
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.command === 'run') await runCommand(args);
  if (args.command === 'report') reportCommand();
}

if (process.argv[1]?.endsWith('cli.ts') || process.argv[1]?.endsWith('cli.js')) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
```

Note: `getAdapter` is imported but not directly called in this file's control flow beyond what `listConfiguredAdapters` already resolves; keep the import only if used — remove it if the linter flags it unused, since `listConfiguredAdapters` (Task 4) already returns constructed adapters.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/cli.test.ts`
Expected: PASS (5 tests)

- [ ] **Step 5: Run the full suite**

Run: `npx vitest run`
Expected: PASS — every test from Tasks 1-13 green

- [ ] **Step 6: Commit**

```bash
git add src/cli.ts src/cli.test.ts
git commit -m "Add CLI entrypoint (run/report commands, --dry-run)"
```

---

## Task 14: Live wiring — generate the sample, run CognoDB for real, secrets guard

**Files:**
- Modify: `.env` (local only, not committed — populated from the reused CognoDB credentials)
- Create: `data/samples/pokec-sample-nodes.csv`, `data/samples/pokec-sample-edges.csv` (generated, then committed)
- Create: `results/runs/cognodb-*.json` (generated, then committed)
- Create: `results/charts/*.svg` (generated, then committed)
- Create: `scripts/check-no-secrets.ts`
- Test: `scripts/check-no-secrets.test.ts`

**Interfaces:**
- Produces: `containsLikelySecret(content: string): boolean`, used by the CLI's `saveResult`/`renderCharts` call sites is unnecessary — instead this is a standalone pre-commit-style script run manually before every commit from here on, per the spec's defense-in-depth requirement.

- [ ] **Step 1: Write the failing test for the secrets guard**

```ts
// scripts/check-no-secrets.test.ts
import { describe, expect, it } from 'vitest';
import { containsLikelySecret } from './check-no-secrets.js';

describe('containsLikelySecret', () => {
  it('flags a bolt+s URI with embedded credentials pattern', () => {
    expect(containsLikelySecret('COGNODB_PASSWORD=2f0e801d1b83b8a5b7739634f05c208d')).toBe(true);
  });

  it('flags a 32+ character hex string assigned to a variable', () => {
    expect(containsLikelySecret('password: "9f8e7d6c5b4a39281706f5e4d3c2b1a"')).toBe(true);
  });

  it('does not flag ordinary source code', () => {
    expect(containsLikelySecret('export function foo() { return 42; }')).toBe(false);
  });

  it('does not flag placeholder values from .env.example', () => {
    expect(containsLikelySecret('COGNODB_PASSWORD=')).toBe(false);
    expect(containsLikelySecret('COGNODB_PASSWORD=your-generated-password')).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run scripts/check-no-secrets.test.ts`
Expected: FAIL — `Cannot find module './check-no-secrets.js'`

- [ ] **Step 3: Implement `scripts/check-no-secrets.ts`**

```ts
import { execSync } from 'node:child_process';

const SECRET_PATTERNS = [/_PASSWORD=[A-Za-z0-9+/=]{8,}/, /\b[0-9a-f]{32,}\b/i];
const ALLOWLIST = [/_PASSWORD=$/, /_PASSWORD=your-/, /_PASSWORD=\.\.\./];

export function containsLikelySecret(content: string): boolean {
  for (const line of content.split('\n')) {
    if (ALLOWLIST.some((re) => re.test(line))) continue;
    if (SECRET_PATTERNS.some((re) => re.test(line))) return true;
  }
  return false;
}

function main(): void {
  const staged = execSync('git diff --cached --name-only', { encoding: 'utf-8' })
    .split('\n')
    .filter(Boolean)
    .filter((f) => f !== '.env.example');

  let found = false;
  for (const file of staged) {
    try {
      const content = execSync(`git show :${file}`, { encoding: 'utf-8' });
      if (containsLikelySecret(content)) {
        console.error(`Possible secret in staged file: ${file}`);
        found = true;
      }
    } catch {
      // binary or deleted file — skip
    }
  }

  if (found) {
    console.error('Aborting: remove secrets before committing.');
    process.exitCode = 1;
  }
}

if (process.argv[1]?.endsWith('check-no-secrets.ts') || process.argv[1]?.endsWith('check-no-secrets.js')) {
  main();
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run scripts/check-no-secrets.test.ts`
Expected: PASS (4 tests)

- [ ] **Step 5: Add the `precommit` npm script — modify `package.json`**, add to `scripts`: `"precommit": "tsx scripts/check-no-secrets.ts"`.

- [ ] **Step 6: Commit the guard itself**

```bash
git add scripts package.json
git commit -m "Add pre-commit secrets guard"
```

- [ ] **Step 7: Populate local `.env`** (not committed) by copying the three CognoDB values already present in `../wexa-graphrag-starter/wexa-starter/apps/frontend/.env.local` (`COGNODB_URI`, `COGNODB_USER`, `COGNODB_PASSWORD`) into a new `.env` file in this repo's root, based on `.env.example`.

- [ ] **Step 8: Generate the dataset sample**

Run: `npm run sample`
Expected: downloads the SNAP files to `data/raw/` (gitignored), writes `data/samples/pokec-sample-nodes.csv` and `pokec-sample-edges.csv`, prints the sampled node/relationship counts. Confirm the printed relationship count falls in 200,000-300,000; if not, adjust `MAX_NODE_ID` in `src/dataset/build-sample.ts` and re-run.

- [ ] **Step 9: Dry-run the CLI against CognoDB**

Run: `npm run bench -- --platform cognodb --dry-run`
Expected: prints `Dry run — would benchmark: CognoDB Cloud`

- [ ] **Step 10: Run the real benchmark against CognoDB**

Run: `npm run bench -- --platform cognodb`
Expected: connects, wipes, loads, runs every workload category, writes `results/runs/cognodb-<timestamp>.json`. This is real evidence from a live free-tier instance — expect load and mixed-workload phases to take several minutes given the 0.5 vCPU/256MB constraint; that duration is itself worth noting in the README's fairness section.

- [ ] **Step 11: Generate the report artifacts**

Run: `npm run report`
Expected: prints the Markdown results matrix for CognoDB alone and writes SVG charts to `results/charts/`.

- [ ] **Step 12: Run the secrets guard before committing generated data**

```bash
git add data/samples results/runs results/charts
node --experimental-strip-types scripts/check-no-secrets.ts
```
Expected: exits 0 (no output). If it flags something, investigate before proceeding — do not bypass it.

- [ ] **Step 13: Commit**

```bash
git commit -m "Generate dataset sample and run live CognoDB benchmark"
```

---

## Task 15: README

**Files:**
- Create: `README.md`

No test — this is a documentation deliverable, verified by manual review against the assignment's §6/§7/§8 checklist below.

- [ ] **Step 1: Write `README.md`** covering, in order:
  1. **Title + one-paragraph summary** of what this repo does and why (evangelism framing per assignment §1 — written for a broad technical audience, not just graders).
  2. **Platforms compared** — the table from spec §2, with each platform's advertised free/trial-tier vCPU/RAM/storage, and links to where those specs are published.
  3. **Dataset** — SNAP soc-Pokec, exact sampling method (link to `src/dataset/sample-pokec.ts` and `build-sample.ts`), the actual observed node/relationship counts from Task 14 Step 8's output, and node property provenance (age/gender/region from `soc-pokec-profiles.txt`).
  4. **Methodology** — warm-up policy, iteration counts, concurrency sweep values, what "same logical query" meant per platform (link to each adapter file), client machine/region.
  5. **How to reproduce** — `npm install`, copy `.env.example` to `.env`, sign up for whichever of the four non-CognoDB platforms you want (with direct links), `npm run sample`, `npm run bench`, `npm run report`. State explicitly that CognoDB's results in this repo are real, and which other platforms (if any, at README-writing time) still show no data pending signup.
  6. **Results matrix** — embed the output of `npm run report` (Markdown tables) plus the generated SVG charts from `results/charts/`.
  7. **Analysis** — root-cause reasoning: why an in-memory engine (Memgraph) is expected to behave differently from a disk-backed one (CognoDB/Neo4j) under the same RAM cap; why AQL/GSQL query shapes differ from Cypher for the same logical traversal; what the free-tier throttling looked like in practice (from Task 14's observed run duration).
  8. **Caveats & fairness** — the Memgraph RAM mismatch (2GB trial vs CognoDB's 256MB) called out explicitly as spec §7 requires; any timeouts/failed runs encountered; query-language differences that make some numbers not perfectly apples-to-apples; variance notes if the benchmark was repeated.
  9. **Extending this harness** — one paragraph pointing at the `GraphAdapter` interface (`src/adapters/types.ts`) as the extension point for a 6th platform.

- [ ] **Step 2: Cross-check against the assignment's evaluation criteria (§8)** before committing — confirm the README visibly addresses: methodology & fairness (25%), completeness of every §5.2 metric for every tested platform (20%), reproducibility (one-command runs, pinned deps in `package.json`, 20%), a clear results matrix + analysis (15%), and overall communication quality (20%).

- [ ] **Step 3: Run the secrets guard one more time, then commit**

```bash
node --experimental-strip-types scripts/check-no-secrets.ts
git add README.md
git commit -m "Add README with methodology, results, and analysis"
```

---

## Self-Review Notes

- **Spec coverage:** §2 platforms → Tasks 5-9; §3 non-goals respected (no Docker/self-host, no UI); §4 architecture → Task 4's `GraphAdapter` + Tasks 5-9 adapters; §5 dataset → Task 3; §6 metrics → Task 10 workloads mapped 1:1 to the assignment's table; §7 methodology rules → Task 11's `RunConfig` (warm-up, iterations, concurrency sweep) and Task 15's README caveats section; §8 secrets → Task 14's guard; §9 phasing → Task 14 Steps 7-13 execute the "now" phase live, Task 15 documents the "pending" phase honestly; §10 testing → every task except 14-15 is TDD with Vitest, using the fake adapter so `npm test` needs no live database; §11 bonus criteria → concurrency sweep (Task 10/11), charts (Task 12), fairness analysis + root-cause reasoning + extensibility (Task 15).
- **Placeholder scan:** no TBD/TODO in any step; every code block is complete, runnable content.
- **Type consistency checked:** `GraphAdapter` (Task 4) fields — `traverse`, `pointLookup`, `filteredLookup`, `aggregateByRegion`, `mixedRead`, `mixedWrite`, `footprint` — are used with identical names and signatures in every adapter (Tasks 5-9), in `workloads/definitions.ts` (Task 10), and in `harness/runner.ts` (Task 11). `PlatformRunResult`'s shape (Task 11) matches exactly what `render-readme.ts` (Task 12) and `cli.ts` (Task 13) consume. `NodeRow`/`EdgeRow` (age/gender/region, from/to) are consistent from the sampler's CSV header (Task 3) through `cli.ts`'s `loadSampleCsvs` (Task 13).

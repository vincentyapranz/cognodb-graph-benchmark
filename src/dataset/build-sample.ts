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

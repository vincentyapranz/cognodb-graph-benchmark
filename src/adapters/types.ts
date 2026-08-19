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

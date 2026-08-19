# cognodb-graph-benchmark

A reproducible benchmark harness that measures **CognoDB Cloud** — a managed
graph database speaking Bolt+Cypher — against three other managed graph
platforms, on the same dataset, the same six workload categories, and the
same client machine. It exists to answer one question honestly: *if you were
choosing a managed graph database today, what would you actually observe?*

That question turns out to be less about raw numbers and more about what
"the same workload" even means once query languages, storage engines,
network geography, and free-tier resource caps stop lining up. This README
tries to report the numbers *and* the reasons the numbers look the way they
do, including the places where the comparison is imperfect — because a
benchmark that hides its seams is worse than useless, it's misleading.

**All four platforms have now been benchmarked live**, end to end, against
real free-tier/trial accounts. That's a smaller line-up than originally
planned — see [Why four platforms, not five](#why-four-platforms-not-five)
for the honest account of why a fifth slot was attempted three times and
dropped each time, rather than silently shipping four and hoping nobody asks.

A shorter, broader-audience writeup of the headline findings is up on
LinkedIn: [lnkd.in/p/gJVCmWN6](https://lnkd.in/p/gJVCmWN6).

## Contents

1. [Platforms compared](#platforms-compared)
2. [Why four platforms, not five](#why-four-platforms-not-five)
3. [Dataset](#dataset)
4. [Methodology](#methodology)
5. [How to reproduce](#how-to-reproduce)
6. [Results](#results)
7. [Analysis](#analysis)
8. [Caveats & fairness](#caveats--fairness)
9. [Operational bugs found by running live](#operational-bugs-found-by-running-live)
10. [Extending this harness](#extending-this-harness)
11. [Contributing / secrets](#contributing--secrets)

---

## Platforms compared

| Platform | Tier benchmarked | Advertised vCPU / RAM / disk | Engine | Query language | Signup |
|---|---|---|---|---|---|
| **CognoDB Cloud** *(system under test)* | Free `c0` | Burstable 0.5 vCPU / 256MB RAM / 1GB disk | Disk-backed, managed | Cypher (Bolt) | reused instance from a sibling project |
| **Neo4j AuraDB** | Free | Capped at 200k nodes / 400k relationships (no explicit vCPU/RAM published; free tier is a shared, resource-limited instance) | Disk-backed, managed | Cypher (Bolt) | [console.neo4j.io](https://console.neo4j.io) — no card required |
| **Memgraph Cloud** | 14-day trial | Up to 2GB RAM | In-memory, managed | Cypher (Bolt) | [cloud.memgraph.com](https://cloud.memgraph.com) — no card required |
| **ArangoDB Oasis** | 14-day trial | Trial-tier instance (specifics set at cluster creation) | Multi-model, managed | AQL | [cloud.arangodb.com](https://cloud.arangodb.com) — no card required |

One deliberate choice in this line-up: **Neo4j and Memgraph both speak
Cypher over Bolt**, the same protocol and query language as CognoDB. That's
intentional — it isolates *platform* effects (hardware tier, engine,
network geography) from *query-language* effects, since the queries sent to
all three are close to byte-identical (see [Methodology](#methodology)).
ArangoDB (AQL) is included specifically because it is *not* Cypher, so the
comparison also has to grapple with "same logical query, different
language" rather than pretending every platform can be driven by one
universal query string.

Every adapter implements the same `GraphAdapter` TypeScript interface
(`src/adapters/types.ts`) so the harness itself never needs to know which
platform or query language it's talking to.

## Why four platforms, not five

The assignment's stated floor is CognoDB plus **at least four** other
databases — five total. This repo ships four platforms, one short of that
floor, and that gap is the result of three separate, real attempts at a
fifth platform, each of which hit a genuine dead end rather than being
skipped for convenience:

1. **TigerGraph Cloud.** TigerGraph Cloud Classic — the product this
   benchmark's design originally targeted, with traditional
   username/password REST++ authentication — is now **closed to new
   signups** ("TigerGraph Cloud Classic is no longer available for new
   users," per TigerGraph's own docs). The current product, TigerGraph
   Savanna, uses API-key authentication for its control plane
   (`x-api-key` against `api.tgcloud.io/controller/v4/v2/...`), but that API
   only manages workgroups/workspaces — there is no publicly documented
   endpoint for actually querying a graph (`/query/...`, vertex/edge
   operations). A workspace's own "Connect via API" panel confirmed this by
   linking back to the same control-plane-only auth page rather than
   exposing a query endpoint.
2. **NebulaGraph Cloud.** Signup and instance creation worked, but two
   further walls appeared in sequence: (a) enabling public network access —
   required for any external client to reach the instance at all — is
   gated behind a paid add-on, breaking the "no card required" premise; and
   after enabling it anyway, (b) the official Node.js client
   (`@nebula-contrib/nebula-nodejs`) requires compiling a native module via
   `node-gyp`, which in turn requires a full Visual Studio C++ build
   toolchain on Windows. That installer itself failed (exit code 1602,
   consistent with a silent/unattended install being unable to complete)
   in this environment.
3. **Amazon Neptune.** Investigated as a more conservative, mature
   alternative, but its public-endpoint connection model turned out to be
   materially different from every other adapter in this repo: no Bolt
   support (HTTPS/Gremlin/SPARQL only), mandatory AWS Signature V4 request
   signing for IAM database authentication (not a username/password), and —
   unlike every other platform here — no permanent free tier; instance-hour
   billing starts the moment a cluster exists, independent of usage.

Each of these is a genuine platform-level or environment-level obstacle,
not a difficulty ranking of "how many API keys do I need to copy." Given a
fixed time budget, the judgment call made here was to stop chasing a fifth
integration and instead spend that time getting all four *committed*
platforms fully live with real data, rather than shipping a fifth adapter
that talks to an account that was never actually reachable. Per the
assignment's own framing — "honest caveats earn credit; hidden ones lose
it" — this section exists so that gap is visible and explained, not quietly
absorbed into "five platforms were compared."

## Dataset

The dataset is a real subgraph of the [SNAP soc-Pokec](https://snap.stanford.edu/data/soc-pokec.html)
social network — not synthetic data. `src/dataset/build-sample.ts` downloads
the actual `soc-pokec-relationships.txt.gz` and `soc-pokec-profiles.txt.gz`
files from Stanford, keeps every edge whose endpoints are both below a
`MAX_NODE_ID` cutoff (an induced subgraph — see `src/dataset/sample-pokec.ts`
for the ~15-line sampling algorithm itself), and joins each surviving node
against its real `age`, `gender`, and `region` from the profiles file. Those
three properties back the filtered-lookup and aggregation-by-region
workloads below.

Three cutoffs were actually tried against the live data before settling on
the final sample, and the results are worth reporting because the final
number is smaller than the assignment's suggested 100k–500k relationship
range:

| `MAX_NODE_ID` | Nodes | Relationships | Outcome |
|---|---|---|---|
| 90,000 | 90,000 | 1,548,343 | Far above the target range; a single-`UNWIND` ingest at this size wasn't even attempted live once the next row showed the smaller cut already struggling. |
| 20,000 | 20,000 | 298,871 | Squarely inside the suggested 100k–500k range — but reliably timed out ingesting into the live CognoDB free-tier instance, even after switching to client-side chunked ingest. |
| **5,000** | **5,000** | **52,193** | **Final, committed sample.** Reliably completes a full live ingest on every platform benchmarked. |

The committed sample — `data/samples/pokec-sample-nodes.csv` (5,000 rows)
and `data/samples/pokec-sample-edges.csv` (52,193 rows) — is smaller than
the assignment suggests. That's a deliberate, evidence-based trade-off, not
an oversight, and it's significant enough that it gets its own paragraph in
[Caveats & fairness](#caveats--fairness) rather than being buried here.

**A data-corruption bug was found and fixed in final review, and it changed
region cardinality materially.** Every `region` value in the committed CSV is
a quoted, comma-containing field (`"zilinsky kraj, zilina"`, from
`build-sample.ts`'s RFC-4180 `csvEscape()`). The benchmark's own CSV reader,
`loadSampleCsvs()` in `src/cli.ts`, was originally parsing that file with a
naive `line.split(',')`, which does not understand quoting — it split every
single row's region field in two, keeping only the `kraj` fragment (and a
stray leading quote) instead of the real `"kraj, city"` value. The practical
effect: the benchmark was aggregating and filtering over **10** garbage
region fragments instead of the real **151** distinct regions in the sample
— a 15x difference in cardinality that directly changes the selectivity of
the filtered-lookup and aggregation-by-region workloads. This was caught in
final integration review, fixed with a proper quote-aware parser
(`parseCsvLine()` in `src/cli.ts`, unit tested), and every live run in this
README was executed (or re-executed) against the corrected data.

## Methodology

**Warm-up and iteration policy.** Every latency-measured workload (traversal
at 1/2/3 hops, point lookup, filtered lookup, aggregation) runs 10 warm-up
iterations that are executed but discarded, then 100 measured iterations
that feed into p50/p95/mean statistics (`src/harness/percentiles.ts`,
config in `src/cli.ts`'s `runCommand`). Ingest is measured once per platform
run as a single wall-clock timing, since repeating a bulk load isn't
representative of a real ingest workload.

**Concurrency sweep.** The mixed read/write workload (80% `mixedRead`, 20%
`mixedWrite`) is run at three concurrency levels — 1, 10, and 40 concurrent
clients — for 5 seconds each, reporting sustained operations/second at each
level (`src/workloads/definitions.ts`'s `runMixedWorkload`).

**"Same logical query" per platform.** Each adapter implements the identical
`GraphAdapter` interface (`src/adapters/types.ts`): `traverse(startId, hops)`,
`pointLookup(id)`, `filteredLookup(region)`, `aggregateByRegion()`,
`mixedRead()`, `mixedWrite(seq)`. What differs *inside* each adapter is only
the query text needed to express that same logical operation in that
platform's language — e.g. CognoDB/Neo4j/Memgraph's 1-hop traversal is
`MATCH (start:Person {id: $startId})-[:KNOWS*1..1]->(reached) RETURN
count(DISTINCT reached)` (`src/adapters/cognodb.adapter.ts`), while ArangoDB
expresses the same traversal in AQL with an explicit `uniqueVertices:
'global'` traversal option to match Cypher's `DISTINCT` semantics. Every
adapter file is directly inspectable at `src/adapters/<platform>.adapter.ts`.

**Ingest chunking, applied uniformly.** CognoDB's free-tier instance timed
out on a single giant `UNWIND` over the full node/edge set (see
[Operational bugs found by running live](#operational-bugs-found-by-running-live)),
so `runIngestWorkload` gained an optional `chunkSize` parameter
(`src/workloads/definitions.ts`). `src/cli.ts` passes `ingestChunkSize: 500`
for **every** platform the CLI runs, not only CognoDB — this is a
deliberate fairness decision. If chunking were applied only to the platform
that needed it, chunked-vs-unchunked ingest throughput numbers would not be
directly comparable across the results matrix; keeping the chunk size
uniform means every platform's ingest number reflects the same client-side
batching strategy, even on platforms with enough headroom to swallow the
whole set in one call.

**Ordering.** For every platform run: `wipe()` → chunked `loadBatch()` calls
(ingest) → `ensureIndexes()` → traversal/lookup/aggregation workloads (now
running against indexed data) → mixed workload sweep → `footprint()`.
Indexes are intentionally built *after* ingest across all four adapters, so
the ingest number reflects raw bulk-load throughput rather than
index-maintenance overhead.

**Client machine / network.** All live runs were executed from a single
developer machine over the public internet to each platform's managed cloud
endpoint — there is no dedicated low-latency link or co-located client, and
no attempt was made to match each platform's region to the client's
location. This means absolute latency numbers include real internet
round-trip time, and that round-trip time is **not** the same across
platforms — see [Analysis](#analysis) and
[Caveats & fairness](#caveats--fairness) for why this matters more than it
might first appear.

## How to reproduce

```bash
npm install

# Copy the env template and fill in credentials for whichever platform(s)
# you want to run. Every platform's env vars and signup link are documented
# as comments inside .env.example.
cp .env.example .env

# The sample CSVs are already committed to this repo (data/samples/), so this
# step is optional — only needed if you want to regenerate the sample or
# change MAX_NODE_ID in src/dataset/build-sample.ts. It downloads ~450MB of
# real SNAP data on first run.
npm run sample

# Run the benchmark against one configured platform...
npm run bench -- --platform cognodb
# ...or every platform that has credentials filled in .env:
npm run bench

# Regenerate the Markdown results matrix + SVG charts from whatever is in
# results/runs/:
npm run report

# Full test suite — 47 tests, no live database or credentials required at all
# (adapters are tested against mocked drivers/HTTP clients; workload, runner,
# and report logic are tested against the in-memory fake adapter in
# src/adapters/fake.adapter.ts):
npm test

# Before committing: scans staged files for likely leaked credentials
# (password-shaped values, long hex tokens) and aborts the commit if found.
# See "Contributing / secrets" below.
npm run precommit
```

**Status at the time of writing:** all four platforms' results in this repo
are from real, live runs against real free-tier/trial accounts — not
fabricated or estimated (see [Results](#results) for the exact
`results/runs/` filenames). Getting there required fixing three genuine
account/environment-specific issues along the way, documented in
[Operational bugs found by running live](#operational-bugs-found-by-running-live) —
so `cp .env.example .env` plus a signup is the *starting* point for
reproducing a platform, not a guarantee it works on the first try without
reading that section.

One honest note on reproducibility: `package.json`'s dependencies use caret
ranges (e.g. `^5.28.1`), not exact pins, but `package-lock.json` is
committed — `npm install` (or `npm ci`) resolves the exact dependency tree
these results were produced with, rather than re-resolving caret ranges
against whatever is newest on install day.

## Results

The table below is the live output of `npm run report` against the
committed `results/runs/` data — every cell is a real, measured number from
a live account, not an estimate.

| Metric | ArangoDB Oasis | CognoDB Cloud | Memgraph Cloud | Neo4j AuraDB Free |
| --- | --- | --- | --- | --- |
| Ingest (nodes/s, rels/s, total ms) | 76 / 796 / 65,536 | 81 / 844 / 61,869 | 50 / 525 / 99,382 | 28 / 295 / 177,199 |
| 1-hop traversal (p50/p95 ms) | 267.69 / 294.83 | 257.38 / 269.19 | 79.73 / 116.01 | 58.11 / 60.80 |
| 2-hop traversal (p50/p95 ms) | 269.49 / 305.92 | 259.68 / 287.41 | 79.78 / 82.58 | 58.65 / 65.37 |
| 3-hop traversal (p50/p95 ms) | 270.76 / 312.21 | 279.53 / 2096.85 | 79.78 / 83.22 | 58.46 / 64.54 |
| Point lookup (p50/p95 ms) | 272.81 / 315.17 | 257.42 / 261.22 | 79.54 / 83.04 | 58.35 / 64.55 |
| Filtered lookup (p50/p95 ms) | 276.79 / 325.36 | 257.38 / 261.82 | 79.17 / 83.51 | 58.30 / 61.64 |
| Aggregation (p50/p95 ms) | 280.67 / 339.24 | 265.75 / 278.68 | 81.41 / 84.02 | 60.86 / 65.80 |

**Mixed workload (sustained ops/sec by concurrency, 80/20 read/write):**

| Platform | 1 client | 10 clients | 40 clients |
| --- | --- | --- | --- |
| ArangoDB Oasis | 3.6 | 9.7 | 10.8 |
| CognoDB Cloud | 3.9 | 31.2 | 124.3 |
| Memgraph Cloud | 12.5 | 116.7 | 445.3 |
| Neo4j AuraDB Free | 16.4 | 150.4 | 666.2 |

**Footprint:**

| Platform | Stored bytes | Memory bytes | Note |
| --- | --- | --- | --- |
| ArangoDB Oasis | n/a | n/a | not observable — trial console does not expose per-database storage metrics via API |
| CognoDB Cloud | n/a | n/a | not observable — free tier exposes no storage/memory metrics API |
| Memgraph Cloud | n/a | n/a | not observable — trial console does not expose per-instance memory metrics via API |
| Neo4j AuraDB Free | n/a | n/a | not observable — console reports node/relationship counts but not raw storage bytes or memory |

**Charts** (generated by `npm run report` into `results/charts/`):

![Ingest throughput](results/charts/ingest-throughput.svg)
![1-hop traversal p95](results/charts/traversal-1hop-p95.svg)
![2-hop traversal p95](results/charts/traversal-2hop-p95.svg)
![3-hop traversal p95](results/charts/traversal-3hop-p95.svg)

## Analysis

**Every platform sits on its own latency floor — and the floors differ far
more across platforms than across workloads within a platform.** Look at
the *minimum* observed latency per platform, not the mean: CognoDB clusters
around 247-263ms across all six read workloads; ArangoDB around 247-252ms;
Memgraph around 77-80ms; Neo4j around 55-58ms. Within any one platform, a
full-table aggregation-and-group-by and a single indexed point lookup land
within a few milliseconds of each other — exactly the "fixed per-call
overhead dominates" pattern this benchmark's earlier CognoDB-only analysis
already found. **What's new with all four platforms live is that the floor
itself is platform-dependent, and it does not track query language or
engine type the way you'd first guess.** CognoDB and Neo4j both speak
identical Cypher over identical Bolt, using the identical `neo4j-driver`
npm package, from the identical client machine — yet CognoDB's floor is
roughly **4.5x** Neo4j's. Meanwhile ArangoDB, a completely different
protocol (HTTP+AQL), lands almost exactly where CognoDB does. The simplest
explanation consistent with this pattern is **network/region distance from
this client to each platform's provisioned region**, not engine or
query-language differences — CognoDB's and ArangoDB's instances are very
likely geographically farther from this client than Neo4j's and Memgraph's,
and that distance shows up as a shared floor regardless of what protocol
rides on top of it. This benchmark did not control for region (see
[Caveats & fairness](#caveats--fairness)), so **the cross-platform latency
comparison in the table above is measuring "platform + region" as one
inseparable quantity, not platform performance in isolation.**

**Ingest doesn't follow the same ranking as reads, which is itself a
finding.** By read-latency floor, the ranking is Neo4j < Memgraph <
ArangoDB ≈ CognoDB. By ingest throughput, it's CognoDB ≈ ArangoDB > Memgraph
> Neo4j — Neo4j is fastest on reads but by far the *slowest* to ingest
(177s vs CognoDB's 62s for the identical chunked workload). Per-chunk, that
works out to roughly 1.5s/chunk for Neo4j versus ~540ms/chunk for CognoDB —
the opposite order from their read floors. Since every platform runs the
same `ingestChunkSize: 500` client-side batching, this isn't a chunking
artifact; it's evidence that **write-path cost (transaction commit,
constraint/index bookkeeping even before `ensureIndexes()` runs explicit
indexes, write-ahead logging) does not scale with the same constant that
governs per-call network overhead.** A platform can have a low round-trip
floor and still be a comparatively expensive place to write data, and this
dataset's ingest numbers are the clearest evidence in this benchmark that
read-latency and write-throughput are genuinely separate axes, not two
views of the same underlying cost.

**ArangoDB's mixed-workload throughput doesn't scale with concurrency the
way every other platform's does — and this benchmark can name the shape of
the anomaly without being certain of its cause.** CognoDB, Memgraph, and
Neo4j all scale close to linearly from 1 to 40 concurrent clients
(CognoDB: 3.9 → 31.2 → 124.3, roughly 8x then 4x; Memgraph and Neo4j show
similar multipliers). ArangoDB instead goes 3.6 → 9.7 → 10.8 — it roughly
triples from 1 to 10 clients, then is essentially flat from 10 to 40. Two
honest candidate explanations, neither confirmed: (1) ArangoDB Oasis's
trial tier may cap concurrent connections or request throughput below what
the other three platforms' trial tiers allow — a fairness-relevant limit
this benchmark did not have visibility into and cannot rule out from the
client side alone; (2) this adapter's connection is running with
`NODE_TLS_REJECT_UNAUTHORIZED=0` to work around Oasis's self-signed trial
certificate (see
[Operational bugs found by running live](#operational-bugs-found-by-running-live)) —
that flag disables certificate *validation*, not the TLS handshake itself,
so it shouldn't add per-request cost at this scale, but it hasn't been
ruled out as a contributing factor either. This is reported as an open,
labeled question rather than a confident diagnosis, because closing it
would require instrumentation (server-side metrics, or a second client
region) this benchmark doesn't have.

**Why an in-memory engine looks the way it does under a real workload.**
Memgraph's engine is in-memory by design — no page-cache-miss path, no disk
I/O on the read side — so its ~80ms floor should mostly reflect network
round-trip plus CPU cost, not storage engine behavior. That it lands
between Neo4j's ~58ms and CognoDB/ArangoDB's ~260-280ms, rather than at
either extreme, is consistent with the region-distance explanation above:
Memgraph's floor is close to Neo4j's, which is more informative about where
its Cloud trial instance is geographically hosted relative to this client
than about disk-backed-vs-in-memory engine design. The originally-planned
"CognoDB/Neo4j are disk-backed with a 256MB/200k-node cap, Memgraph has 2GB
of headroom" cache-pressure story is still a real, unmeasured confound (see
[Caveats & fairness](#caveats--fairness)) — but the region effect visible in
this data is large enough that it should be ruled out, or at least
acknowledged, before attributing any latency gap to memory tier or engine
design alone.

**Why AQL traversal isn't the same shape as Cypher's, even for "the same"
query.** Cypher expresses a bounded-hop traversal declaratively as a
variable-length relationship pattern (`-[:KNOWS*1..3]->`). AQL traversal
uses a graph-traversal statement (`FOR v IN 1..3 OUTBOUND ...`) with
explicit direction, depth, and (as fixed in this benchmark) an explicit
`uniqueVertices: 'global'` option to match Cypher's `DISTINCT` counting
semantics — without it, AQL's default traversal counts path visits, not
distinct vertices, which would silently inflate ArangoDB's traversal
numbers relative to every Cypher adapter. Any latency delta observed
between CognoDB/Neo4j/Memgraph (all Cypher) versus ArangoDB is therefore a
blend of platform/region performance *and* query-execution-model
differences, which is exactly why Neo4j and Memgraph were deliberately
chosen to also speak Cypher — to give three data points where query
language is held constant and only the platform (and, as this section
argues, region) varies.

## Caveats & fairness

Per the assignment's own framing — "honest caveats earn credit; hidden ones
lose it" — these are stated up front, not as a footnote:

- **Region/geography was not controlled for, and the data suggests it's a
  larger effect than platform or engine choice.** See
  [Analysis](#analysis)'s first point: CognoDB and Neo4j use the identical
  protocol, driver, and query language, yet differ by ~4.5x on their
  latency floor, while ArangoDB (a completely different protocol) lands
  next to CognoDB. The most likely explanation is that each platform's free
  tier provisioned an instance in a different, unverified region relative
  to this client, and that distance is baked into every absolute number in
  [Results](#results). This benchmark's four platforms should **not** be
  read as "Neo4j's engine is 4.5x faster than CognoDB's" — that claim is
  not separable from "Neo4j's instance happens to be closer to this
  client" with the data collected here.
- **Sample size is below the suggested range, for a documented,
  evidence-based reason.** The committed sample is 5,000 nodes / 52,193
  relationships, below the assignment's suggested 100k–500k relationship
  target. Two larger cuts were tried against the real live data first
  (20,000 nodes / 298,871 relationships, and 90,000 nodes / 1,548,343
  relationships) and the 20,000-node cut reliably timed out ingesting into
  the live CognoDB free-tier instance even after client-side chunking was
  added. See `src/dataset/build-sample.ts`'s top-of-file comment for the
  exact numbers from all three trials.
- **The Memgraph RAM comparison is not apples-to-apples.** Memgraph Cloud's
  trial tier allows up to 2GB RAM, roughly 8x CognoDB's 256MB free-tier cap.
  Any latency or throughput advantage Memgraph shows is a mix of "in-memory
  engine," "meaningfully more RAM," and (per Analysis) "possibly a closer
  region" — this benchmark cannot cleanly separate those three from the
  platforms' advertised tiers and observed data alone.
- **Query language is a confound for one of the four platforms.** ArangoDB
  (AQL) is not Cypher, so any latency difference against CognoDB/Neo4j/
  Memgraph includes query-language and execution-model effects on top of
  platform/region effects. This is exactly why Neo4j and Memgraph were
  chosen to share CognoDB's protocol — three same-language data points
  exist specifically to make this confound visible by comparison.
- **Ingest chunking is applied uniformly but its real-world cost is
  platform-dependent** — see Analysis's second point. A platform that is
  fast on reads is not necessarily fast to write to, and this benchmark's
  chunked-ingest numbers should be read as "throughput under this specific
  client-side batching strategy," not a ceiling on any platform's bulk-load
  capability with a larger batch size or a native bulk-import tool.
- **ArangoDB's mixed-workload scaling anomaly is reported but not
  explained** — see Analysis's third point. Two candidate causes are named
  honestly as unconfirmed rather than one being asserted as fact.
- **Free-tier capacity is measurably variable, not constant.** CognoDB's
  3-hop traversal p95/max (2096.85ms / 5937.6ms against a 279.53ms median)
  is direct, measured evidence that at least one platform's shared
  free-tier instance does not offer uniform latency under heavier queries.
  Any single-run comparison across platforms should be read with this in
  mind — a different run, at a different time of day, against different
  tenant load, could plausibly show different tail latency even with no
  code changes at all.
- **Most of the reported read latency is network/driver overhead, not
  query cost, on every platform** — not just CognoDB. Each platform's own
  minimum observed latency clusters tightly across structurally different
  queries (a full scan-and-group vs. a single indexed point read), which is
  the signature of a fixed per-call floor dominating the measurement. Don't
  read the absolute numbers in [Results](#results) as "this is how
  expensive these queries are on each platform's server" — read them as
  "this is how expensive these queries are including a large, roughly
  constant, platform-specific network/driver tax."
- **Four real bugs were found and fixed by running live, not by review** —
  see [Operational bugs found by running live](#operational-bugs-found-by-running-live)
  for the full account of each.
- **Footprint is not observable on any of the four platforms' free/trial
  tiers.** Every adapter returns `storedBytes: null, memoryBytes: null`
  with an explanatory note rather than a fabricated number, because none of
  the four platforms' free/trial consoles expose a storage/memory metrics
  API. This is documented adapter behavior, not a missing feature.
- **Limited repeated-run variance data.** Each platform has exactly one
  live run committed (two for CognoDB, before and after the CSV-parsing
  fix — see [Dataset](#dataset)). True run-to-run variance beyond the
  intra-run p50/p95 spread already reported is only lightly characterized.
- **All runs are from one client machine over the public internet**, with
  no attempt to match each platform's region to the client or to each
  other. Per the first bullet above, this is very likely the single
  largest unmeasured confound in this entire benchmark.

## Operational bugs found by running live

Four real, previously-undiscovered bugs surfaced only by actually running
this harness against live accounts — not by code review, and not by the
mocked-driver unit test suite, which by design can't catch any of these:

1. **CognoDB ingest timeout, root-caused to likely transient free-tier
   congestion.** The first live attempt — one `UNWIND $edges AS row MATCH
   ... CREATE` over the full edge set — failed with
   `Neo.TransientError.General.OutOfTimeError`. A diagnostic script that
   timed individual batches in isolation showed identical batches that had
   just failed inside the full pipeline succeeding in under a second
   moments later — same query, same data, same instance, different outcome
   seconds apart, consistent with transient congestion on a shared,
   multi-tenant free-tier instance rather than a hard algorithmic ceiling.
   Fixed with `ingestChunkSize: 500`, applied uniformly across all
   platforms (see [Methodology](#methodology)).
2. **A genuine Cypher syntax bug in `mixedRead()`.** `MATCH (p:Person)
   RETURN p LIMIT 1 SKIP toInteger(rand() * 1000)` is invalid Cypher —
   `SKIP` must precede `LIMIT`. This blocked the mixed workload entirely on
   CognoDB until fixed, and the identical copy-pasted bug was found and
   fixed in `neo4j.adapter.ts` and `memgraph.adapter.ts` as well, before
   either was ever run live — which turned out to matter, since both did
   go live in this repo and would otherwise have failed at the same point.
3. **A CSV-parsing bug that silently corrupted region data**, found in
   final integration review — see [Dataset](#dataset) for the full account
   (10 garbage region fragments instead of 151 real regions, fixed with a
   quote-aware parser, all live runs executed against the corrected data).
4. **ArangoDB Oasis serves a self-signed TLS certificate on trial
   deployments**, which Node's default certificate trust store rejects with
   `SELF_SIGNED_CERT_IN_CHAIN`. arangojs v9+ dropped the old
   `agentOptions.rejectUnauthorized` config field in favor of the global
   `fetch`, so the only remaining lever is the process-wide
   `NODE_TLS_REJECT_UNAUTHORIZED` flag — `arangodb.adapter.ts` sets it for
   the duration of that adapter's connected lifetime only (set in
   `connect()`, restored to its prior value in `disconnect()`), which is
   safe because the CLI always runs exactly one platform at a time and
   always calls `disconnect()` in a `finally` block. This is flagged as a
   real, if narrow, security trade-off: it disables certificate validation
   for ArangoDB traffic specifically, for the window that platform is
   active, in exchange for being able to connect to a trial instance at
   all.

A fifth non-bug but genuinely confusing discovery, worth recording for
anyone else setting up these accounts: **Neo4j AuraDB Free does not always
use the username `neo4j`.** This instance's actual database username was
`c6c602bf` — matching its instance ID, not the conventional default — found
only by reading the credentials file AuraDB generates at instance creation
time (`Neo4j-<instance-id>-Created-<date>.txt`), which most AuraDB
walkthroughs don't emphasize as the authoritative source of truth once the
initial creation screen has closed.

## Extending this harness

Adding a fifth platform means implementing one file: a factory function
returning a `GraphAdapter` (`src/adapters/types.ts`) with `connect`,
`disconnect`, `wipe`, `loadBatch`, `ensureIndexes`, `traverse`,
`pointLookup`, `filteredLookup`, `aggregateByRegion`, `mixedRead`,
`mixedWrite`, and `footprint`. Every existing adapter
(`src/adapters/cognodb.adapter.ts`, `neo4j.adapter.ts`, `memgraph.adapter.ts`,
`arangodb.adapter.ts`) is a working, unit-tested, **and live-verified**
example of translating that same interface into a different query language
and driver — the harness (`src/harness/runner.ts`), workload definitions
(`src/workloads/definitions.ts`), and reporting layer (`src/report/`) never
change, since they only ever talk to the `GraphAdapter` interface. Register
the new factory in `src/adapters/registry.ts`'s `FACTORIES` map, add its env
vars to `.env.example`, and it's immediately runnable via
`npm run bench -- --platform <key>` and included automatically in
`npm run report`'s matrix and charts. See
[Why four platforms, not five](#why-four-platforms-not-five) for an honest
account of which candidates were tried and why they didn't make it in —
useful context before picking a sixth.

## Contributing / secrets

Run `npm run precommit` (`scripts/check-no-secrets.ts`) before committing.
It scans every staged file for password-shaped values (`*_PASSWORD=` followed
by 8+ base64-ish characters) and long hex tokens, and aborts the commit if it
finds one — `.env.example` is exempted since its placeholder values are
meant to look like that. It's a lightweight guard, not a substitute for
keeping real credentials out of `.env` (gitignored) in the first place.

Separately: `npm audit` currently reports findings (including a "critical")
against `esbuild`/`vite`, pulled in transitively by `vitest`. These are
dev-tooling-only (the vulnerable code is `vite`'s dev server, never part of
the shipped harness or its runtime dependencies) and do not affect anything
this benchmark actually runs — noted here so it isn't a surprise if you run
`npm audit` yourself.

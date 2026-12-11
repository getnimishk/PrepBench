---
id: topics-and-partitions
title: Topics, Partitions, and Partition Sizing
summary: Understand how topics and partitions work on disk, how routing and consumer scaling emerge from partitions, and how to size partition counts using real architectural tradeoffs.
sources: §3, §5, §7, §10, §12, §13, §20 · Apache Kafka 4.3 Topics, Partitions & Sizing
---

## 1. Topics as Event Streams & Contracts

A **topic** is the named logical boundary that separates unrelated event streams—such as `orders.order.lifecycle`, `payments.payment.authorized`, or `iot.sensor.readings`.

Co-locating events into one topic vs splitting them depends on three rules:

- **Ordering need:** Events that must stay ordered relative to each other (an order's `CREATED`, `PAID`, `SHIPPED`) belong in the same topic under the same partition key.
- **Shared retention & cleanup policy:** A 7-day clickstream (`delete`) and an indefinite user-profile changelog (`compact`) cannot share one topic cleanly.
- **Clear team ownership:** Assign one producing owner team per topic so schemas, retention SLAs, and compatibility rules change safely.

### Enforced Naming Rules & Practical Conventions
- **Allowed characters & limit (`Topic.java`):** Up to **249 characters** using ASCII letters, digits, `.`, `_`, and `-` (the `249` limit exists because broker directories are named `<topic>-<partition>`). Names starting with `__` are reserved for Kafka internals (`__consumer_offsets`, `__transaction_state`, `__cluster_metadata`).
- **Metric collision trap:** JMX metrics normalize `.` and `_` identically, so `orders.eu` and `orders_eu` collide in monitoring metrics—and Kafka rejects colliding topic creation. Pick **one separator** org-wide and never mix periods and underscores.
- **Disabled auto-creation in shared clusters:** Although `auto.create.topics.enable` defaults to `true`, relying on it creates accidental 1-partition, RF=1 topics from client typos. Create topics explicitly with deliberate partition and durability settings.

## 2. Inside a Partition: Storage, Offsets & Routing

If a topic is the logical stream name, a **partition** is the physical ordered log that makes Kafka work. A beginner mistake is thinking **partitions equal storage splitting only**. In reality, a Kafka partition is simultaneously the fundamental unit of **four core properties**:

- **Ordering:** Kafka guarantees strict append order **only within a single partition** (no global order across partitions).
- **Parallelism:** Brokers serve and replicate individual partitions concurrently, and consumer groups parallelize work at partition granularity.
- **Storage:** On each broker's `log.dirs`, each partition lives in its own `<topic>-<partition>` folder containing rolling immutable **`.log` segment files** (default `segment.bytes = 1 GiB`, `segment.ms = 7 days`) plus sparse **`.index`** and **`.timeindex`** lookup files.
- **Replication:** Every partition has one Leader and followers replicated across brokers in an In-Sync Replica set (ISR).

### How Records Enter Partitions
1. **Keyed records:** The producer computes `hash(key) % partition_count`. Equal keys always land in the same partition in append order (while partition count remains fixed).
2. **Keyless records (`key = null`):** The producer uses sticky batching, filling one partition's batch (`batch.size`) before moving on so load spreads evenly across partitions without sacrificing batch compression.

![Topic, Partition Logs, Segments & Per-Partition Routing: a keyed record hashes deterministically to Partition 0 while each partition stores rolling .log and .index segments on disk](/assets/content/packs/kafka/topic-partition-segments.svg)

## 3. How Partitions Scale Consumers (The Golden Rule)

Inside a single consumer group (`group.id`), Kafka assigns each partition to **at most one active consumer instance** at any moment. That creates Kafka's **first concurrency ceiling**:

> **Maximum active consumers in a consumer group `<=` number of partitions**

If a topic has **3 partitions**, at most **3 consumers** in one group can read concurrently—starting a **4th consumer** leaves it **idle** with zero partitions assigned. *(Kafka 4.2+ Share Groups relax this limit only for workloads that give up per-partition ordering.)*

![First principle: a partition is the unit of parallelism, ordering, storage and replication; Golden Rule: with 3 partitions and 4 consumers in one group, 3 consume actively while Consumer 4 stays idle](/assets/content/packs/kafka/partition-unit-and-parallelism.svg)

## 4. Why Partition Count Is an Architectural Tradeoff

Engineers frequently claim **"More partitions = better scalability."** That half-truth causes production outages. Every partition adds parallel throughput capacity **and** real operational cost on brokers and clients.

- **Under-partitioning (`too few`):** Bottlenecks ingestion bandwidth across brokers, starves consumer pools below their needed worker count, and forces disruptive partition expansions later.
- **Over-partitioning (`too many`):** Multiplies open file descriptors across every replica, inflates memory/socket buffers, increases follower replication and KRaft metadata load, slows broker failover leader elections, and lengthens consumer rebalance coordination (`50,000+` partitions cause serious operational strain; older Kafka sizing guidance often kept clusters near `~2,000` partitions per broker, and while modern hardware and KRaft handle more, creating `100,000` tiny partitions remains a classic anti-pattern).

| Partition Direction | Architectural Effect |
|---|---|
| More partitions | Higher aggregate write & read throughput across brokers |
| More partitions | Higher consumer-group worker parallelism (`<= partitions`) |
| More partitions | Higher open file handles, page/socket buffers, and KRaft metadata load |
| More partitions | Longer leader election & rebalance coordination work at extreme counts |
| More partitions | Narrower per-partition ordering scope across keys |
| Fewer partitions | Simpler operations and lighter broker resource footprint |
| Fewer partitions | Lower throughput ceiling and strict consumer scaling limit |

## 5. Six Sizing Factors & The 4-Step Worked Method

### The Six Sizing Factors
1. **Throughput:** Peak topic MB/s divided by how many MB/s a **single partition** sustains under your actual record size, batching, compression, and `RF=3` replication (`acks=all`).
2. **Consumer Parallelism:** If downstream processing requires `1 CPU core` per stream and you need `20` concurrent workers to avoid lag, you need at least `20` partitions.
3. **Ordering Constraints:** Strict key-level ordering keeps all events for an `OrderId` or `AccountId` in a single partition lane. Tightening ordering restricts concurrency on busy entities—**ordering inherently trades off scalability**.
4. **Future Growth & Expansion Hazard:** Starting with `2 partitions` forever backfires because **Kafka cannot shrink partition counts**, and expanding partitions later alters `hash(key) % N`. Existing records remain in old partitions while new records for the same key route elsewhere, breaking key-level order during catch-up.
5. **Broker Capacity:** Every partition allocates per-replica segments, buffers, replication threads, and leader election slots.
6. **Rebalancing Overhead:** Very high partition counts increase coordination work during restarts and failovers (even with Kafka 4.0+ incremental `group.protocol=consumer`).

![Expanding a keyed topic from 2 partitions to 4 partitions changes hash(key) % N: old events for ORDER-101 stay in Partition 0 while new events write to Partition 2, breaking per-key ordering](/assets/content/packs/kafka/partition-growth-key-remap.svg)

### Worked 4-Step Sizing Calculation
Suppose a payment pipeline averages heavy load with a peak of **`50,000 messages/sec`**, averaging **`2 KB` per record** (`~100 MB/sec` peak):

- **Step 1 — Estimate Peak Traffic:** `50,000 msg/s × 2 KB = ~100 MB/sec`.
- **Step 2 — Benchmark Single-Partition Capacity:** Production-like benchmark shows `1` partition handles **`10 MB/sec`** → throughput requires `100 / 10 = 10 partitions`.
- **Step 3 — Check Consumer Parallelism:** Suppose the analytics consumer needs **`20` parallel instances** (`1` worker per partition) → `max(10, 20) = 20 partitions`.
- **Step 4 — Add Growth Headroom & Validate Cluster:** Provision **`2×` future capacity** upfront (`40 partitions`) so key hashing stays undisturbed as volume doubles, then verify total partitions per broker fit comfortably inside your cluster budget.

![Choosing a partition count: too few caps consumer parallelism and broker spread and is costly to grow later; too many adds files, leader elections, replication and metadata; size it from throughput and consumer parallelism, take the larger, add headroom, then check the cluster can carry it](/assets/content/packs/kafka/kafka-partition-count.svg)

**Starting heuristics vs official docs:** Common rough starting points cited in industry practice are `3–12 partitions` (small topics), `12–100` (medium), and `hundreds+` (high-throughput streaming), **yet official Apache Kafka docs prescribe no fixed ranges**—always treat these strictly as initial points to validate with your own single-partition benchmark.

## 6. Why Partition Count Cannot Solve Hot Keys

Even a perfectly sized **100-partition** topic cannot rescue skewed keys.

Suppose **`Customer A` generates 90% of all events**, and you key messages by `CustomerId` to keep customer history ordered. Regardless of whether the topic has `4` or `100` partitions, `hash("Customer A") % N` routes **every single event for `Customer A` to the exact same partition** (`hot partition problem`). One broker partition and one consumer saturate while the other 99 stay nearly idle.

![A hot key: with key CUST_A, 90% of traffic lands on one partition; bucketing the key as CUST_A_0 to CUST_A_3 spreads it over four partitions, keeping order only within each bucket](/assets/content/packs/kafka/kafka-hot-key-bucketing.svg)

Solving skewed traffic goes beyond partition counts—it requires changing how keys, topics, or consumers trade strict ordering for parallelism (covered in full in the next chapter, **Hot Partitioning: Ordering vs Scalability Tradeoffs**).

## 7. Practical CLI, Misconceptions & Interview Playbook

Create topics with deliberate settings and inspect partition distribution on your cluster:

```powershell
# Create topic explicitly sized (no auto-creation defaults)
kafka-topics.bat --bootstrap-server localhost:9092 --create --topic orders.lifecycle --partitions 6 --replication-factor 1

# Inspect partition leaders, replicas, and ISR
kafka-topics.bat --bootstrap-server localhost:9092 --describe --topic orders.lifecycle

# Verify how records spread across partitions (spot skew early)
kafka-get-offsets.bat --bootstrap-server localhost:9092 --topic orders.lifecycle
```

### Common Misconceptions
| Myth | Reality in Apache Kafka 4.x |
|---|---|
| "Partitions only split storage across disks." | **False.** Partitions are Kafka's fundamental unit of ordering, consumer concurrency, replication, and broker throughput. |
| "More partitions always improve scalability cleanly." | **False.** Over-partitioning bloats broker file handles/buffers/KRaft metadata, lengthens leader elections, and slows rebalances. |
| "Expanding partitions from 10 to 40 solves a hot-key partition." | **False.** All records for that hot key still hash to **one** partition—plus expanding remaps keys and disrupts per-key order. |
| "Small/Medium/Large heuristics replace capacity benchmarking." | **False.** Official Kafka docs offer no universal table—benchmark single-partition MB/s and p99 latency on realistic hardware. |

## TPM & System Design Interview Answer

A weak candidate stops at *"More partitions = more scalability."* An architecture-grade answer covers all **7 dimensions** concisely:
1. **Throughput math** (`Peak MB/s ÷ benchmarked single-partition MB/s`).
2. **Consumer parallelism** (`max active consumers <= partitions`).
3. **Ordering scope** (per-partition guarantee trades off parallelism per entity).
4. **Growth headroom** (`~2×` upfront because shrinking is impossible and expanding remaps keys).
5. **Broker resource overhead** (segment files, memory, ISR replication, failover election cost).
6. **Rebalancing cost** (coordination footprint on massive clusters).
7. **Hot-partition mitigation** (finer keys, deterministic salting, or tenant isolation when traffic skews).

### Quick Revision Summary
- **Partition = unit of:** Parallelism, Ordering, Storage Segments (`.log`/`.index`), and Replication (`Leader + ISR`).
- **Sizing formula:** `Partitions = max(Peak_MBps / Single_Part_MBps, Peak_Consumers) × Growth_Buffer`.
- **Hard constraints:** Never shrinkable; growing remaps `hash(key) % N`; hot keys still overload 1 partition.

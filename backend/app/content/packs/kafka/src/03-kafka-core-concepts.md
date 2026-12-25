---
id: kafka-core-concepts
title: Kafka Core Concepts and Terminology
summary: Understand Producer, Consumer, Topic, Partition, Offset, Broker, Consumer Group, Consumer Offset.
sources: §1, §2, §3, §5, §12, §13, §22 · Apache Kafka 4.3 Terminology & Design
---

## 1. The Eight Core Kafka Terms at a Glance

Before exploring cluster topology or tuning, every Kafka term below has one precise meaning and responsibility.

Each partition has one **Leader**: the broker that handles writes for that partition.

| Term | Meaning | Key Rule to Remember |
|---|---|---|
| **Producer** | Client application that creates records, serializes them to bytes, selects a partition, and publishes them to Kafka | Sends batches straight to each partition's Leader broker |
| **Consumer** | Client application that pulls records sequentially from Kafka topics and processes them | Reads at its own pace via `poll()`; non-destructive to the log |
| **Topic** | Logical named category or stream of related events (e.g., `orders`, `payments`) | Multi-producer & multi-subscriber; divided physically into partitions |
| **Partition** | An ordered, immutable, append-only log inside a topic | Smallest unit of **ordering**, **replication**, and **consumer group parallelism** |
| **Offset** | Unique monotonic integer (`0, 1, 2, ...`) identifying a record's exact slot inside ONE partition | Offsets are per partition only—never global across a topic |
| **Broker** | A running Kafka server node storing partition logs and serving produce/fetch + metadata requests | A cluster holds multiple brokers; a topic's partitions are spread across them |
| **Consumer Group** | A group of consumers sharing one `group.id` to read a topic together in parallel | Each partition is owned by **at most 1 consumer** inside a given group |
| **Consumer Offset** | The persisted checkpoint saved in Kafka (`__consumer_offsets`) recording how far a Consumer Group has read per partition | Should be **`last processed + 1`** (the **next** offset to read on restart) |

## 2. How Topics, Partitions, and Offsets Organize Data

A **Topic** is like a logical folder name; inside it are one or more **Partitions**, and each partition is a strictly ordered append-only log indexed by **Offset**:

```
Topic: orders (3 partitions)
  Partition 0:  [0] ORDER-105 CREATED
  Partition 1:  [0] ORDER-102 CREATED   [1] ORDER-102 PAID
  Partition 2:  [0] ORDER-101 CREATED   [1] ORDER-104 CREATED   [2] ORDER-101 PAID
```

- **Exact Record Coordinate:** A record is uniquely identified only by **`(Topic, Partition, Offset)`**—because offset `0` exists independently in Partition 0, Partition 1, and Partition 2.
- **Ordering Scope:** Kafka guarantees strict order **inside a single partition**, not across different partitions. Giving related events the same **key** (e.g., `ORDER-101`) hashes them to the same partition so they stay ordered. This holds while the number of partitions stays the same.
- **Immutability:** Once appended at an offset, a record is never edited in place and its offset is never renumbered.

## 3. Producers and Brokers: Publishing into the Cluster

- **Broker:** Stores partition directories (`<topic>-<partition>`) on disk. In a cluster of brokers, each partition has **one Leader broker** (handling client writes and default reads) and optional **Follower brokers** (keeping replicated copies). Any broker can answer metadata requests telling clients which broker leads every partition.
- **Producer:** Converts record keys and values to bytes, assigns the partition (`hash(key)` if keyed, or sticky batching if unkeyed), groups records into batches, and sends them directly to the partition's **Leader Broker**—no central proxy needed.

## 4. Consumers, Consumer Groups, and Consumer Offsets

- **Consumer:** Pulls records from partition leaders in offset order. Because consumers pull, a slow consumer simply falls behind rather than being overwhelmed by broker pushes. That is safe as long as it catches up before retention removes the records it hasn't read.
- **Consumer Group:** Consumers configured with the same `group.id` divide a topic's partitions so **one partition belongs to only one member of that group at a time**:

```
Topic `orders` (3 partitions):
  Group `billing`   (2 consumers): C1 reads P0, P1  |  C2 reads P2
  Group `analytics` (1 consumer):  A1 reads P0, P1, P2  (independent offsets!)
```

- **Parallelism rule:** If `orders` has `3` partitions and group `billing` launches `4` consumers, the 4th consumer sits **idle**.
- **Consumer Offset vs Current Position:** In memory, the consumer advances its **position** as soon as `poll()` fetches records. Separately, committing saves the **Consumer Offset** (`last_processed + 1`) into Kafka's internal `__consumer_offsets` topic. Kafka stores whatever offset the application commits; it doesn't check that the work was done.
- **Crash example:** In Partition 0, C1 has processed offsets `0` to `4` but last committed `3`. It crashes. Another consumer in the group takes over and starts at `3`, so records `3` and `4` are processed **again**.

## 5. Common Misconceptions

| Myth | Reality |
|---|---|
| "Offset 100 means the 100th message in the entire topic." | **False.** Each partition numbers its own records, starting from `0`. Old records expire and some numbers can be skipped, so an offset is a position, not a count. |
| "Adding a 10th consumer to an 8-partition topic makes it faster." | **False.** Inside a consumer group, each partition assigns to at most 1 consumer—2 consumers will sit idle. |
| "Consumer Offset equals the offset of the last message finished." | **False.** Consumer Offset should point to the **next** offset to read (`last_processed + 1`). |

## 6. Concept Check & Review Questions

**Q1: Two records both have offset 5. Are they the same record?**
Not necessarily. Offsets are numbered separately in each partition, so you also need the topic and partition: `(Topic, Partition, Offset)`.

**Q2: `ORDER-101`'s events must stay in order. What do you set?**
Give them all the same **key**, such as `ORDER-101`. They then go to the same partition, where Kafka keeps order, as long as the number of partitions stays the same.

**Q3: A topic has 3 partitions and a group has 5 consumers. How many are idle?**
**Two.** Each partition goes to at most 1 consumer in the group, so only 3 can work. The reverse is fine: one consumer can read several partitions.

**Q4: You finished offset 41. What do you commit, and what happens if you crash first?**
Commit `42`, the next offset to read. If you crash before committing, the group starts again from the last committed offset, so offset 41 is processed again.

## Quick Revision Summary

- **Write side:** `Producer` sends records → `Broker` (Leader of target `Partition` inside `Topic`) appends and assigns `Offset`.
- **Read side:** `Consumer` instances inside a `Consumer Group` pull exclusively assigned partitions and commit `Consumer Offsets` (`next unread offset`) to `__consumer_offsets`.
- **Golden rules:** Ordering is per `Partition`; max active group size = `Partition` count; unique address = `(Topic, Partition, Offset)`.

**Next:** Chapter 4 shows how brokers, Leaders and copies work together in a cluster.

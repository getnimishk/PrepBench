---
id: kafka-introduction
title: Kafka Introduction
summary: Understand what Kafka is, core characteristics, and Kafka vs traditional message queues.
sources: §1, §2, §5, §6, §9, §13, §23 · Apache Kafka 4.3 Introduction & Design
---

## 1. What is Apache Kafka?

The most accurate definition of Apache Kafka is:

> **Kafka is a distributed, fault-tolerant, append-only event streaming platform built around partitioned logs.**

### Kafka is NOT primarily
- just a queue
- just pub-sub
- just messaging middleware
- just an event bus

Those are partial behaviors. At its core, Kafka is:

```
Distributed + Partitioned + Immutable Log
```

Everything else—scalability, fault tolerance, multi-subscriber replay, and stream processing—emerges from that design.

In **Kafka 4.x**, cluster coordination and metadata also live inside Kafka itself, managed by **KRaft**, Kafka's built-in way of managing cluster information (Apache ZooKeeper was completely removed in Kafka 4.0).

Here are the main parts in one picture. Don't worry about learning every name yet: Chapter 3 defines them one by one.

```scene
{
  "id": "what-is-kafka",
  "layout": "what-is-kafka",
  "title": "The main parts of a small Kafka cluster",
  "note": "A few things are left out to keep this first picture simple: offsets, broker failures, and which consumer reads which partition. The colours of the records are only decoration, and which controller is active is just an example.",
  "fallback": {"src": "/assets/content/packs/kafka/kafka-big-picture.svg", "alt": "Kafka end to end: a producer writes keyed records to a topic's partitions, each partition is replicated across three brokers, and two consumer groups read the same partitions independently with their own committed offsets"},
  "sources": "§5, §7, §9, §12, §13",
  "data": {"leaders": [1, 2, 3], "activeController": 1, "groups": [{"part": "group-a", "consumers": 3}, {"part": "group-b", "consumers": 2}]},
  "captions": {"cluster": "Kafka cluster (3 brokers)", "clusterShort": "Kafka cluster", "topic": "Topic: orders", "broker": "Broker", "leader": "Leader", "follower": "Follower", "controller": "Controller", "active": "(active)", "standby": "(standby)", "quorum": "KRaft controllers", "producer": "PRODUCER", "producerSub": "(application)", "controlPlane": "Controllers (KRaft)", "controlPlaneText": "Keep track of the cluster: its brokers, its topics and who leads each partition.", "dataPlane": "Brokers", "dataPlaneText": "Store the events in topics and partitions, with copies on other brokers.", "group-a": "CONSUMER GROUP A", "group-aShort": "GROUP A", "group-aSub": "(e.g. order processing)", "group-b": "CONSUMER GROUP B", "group-bShort": "GROUP B", "group-bSub": "(e.g. analytics)"},
  "illustration": {"title": ["WHAT IS ", "APACHE KAFKA?"], "subtitle": "A small event streaming cluster", "definition": "Apache Kafka lets applications publish and subscribe to streams of events, stores those events durably, and lets you process them as they happen or later.", "legend": [{"mark": "leader", "text": "Leader: takes all writes for its partition"}, {"mark": "follower", "text": "Follower: copies its Leader"}, {"mark": "copy", "text": "One copy of a partition"}, {"mark": "flow", "text": "Records going in and out"}, {"mark": "replication", "text": "Replication: copies kept on other brokers"}], "glossary": [{"term": "Topic", "text": "A named stream of events, such as orders. Many producers can write to it and many consumers can read it."}, {"term": "Partition", "text": "A part of a topic: an ordered log of records. Partitions are spread over the brokers."}, {"term": "Replication", "text": "Each partition is copied to several brokers. One Leader takes the writes and followers fetch from it."}, {"term": "Consumer group", "text": "Consumers that share a topic's partitions. Each group reads independently of the others."}, {"term": "KRaft controller", "text": "Manages the cluster's metadata, such as which brokers are alive."}]},
  "cameras": [
    {"key": "whole", "label": "Overview"},
    {"key": "brokers", "label": "Brokers"},
    {"key": "controllers", "label": "Controllers"},
    {"key": "flow", "label": "Data flow"}
  ],
  "parts": [
    {"id": "broker-1", "name": "Broker 1", "text": "A server in the cluster. It holds a copy of every partition of orders and leads P0."},
    {"id": "broker-2", "name": "Broker 2", "text": "A server in the cluster. It holds a copy of every partition of orders and leads P1."},
    {"id": "broker-3", "name": "Broker 3", "text": "A server in the cluster. It holds a copy of every partition of orders and leads P2."},
    {"id": "controller-1", "name": "Controller 1 (active)", "text": "The active controller. It manages the cluster's metadata, such as who leads each partition."},
    {"id": "controller-2", "name": "Controller 2 (standby)", "text": "A standby, ready to take over from the active controller."},
    {"id": "controller-3", "name": "Controller 3 (standby)", "text": "Another standby. With three controllers, the cluster can lose one and carry on."},
    {"id": "partition-0", "name": "Partition P0", "text": "One of the three parts of the topic orders. Its Leader is on Broker 1, with follower copies on Brokers 2 and 3."},
    {"id": "partition-1", "name": "Partition P1", "text": "Its Leader is on Broker 2, with follower copies on Brokers 1 and 3."},
    {"id": "partition-2", "name": "Partition P2", "text": "Its Leader is on Broker 3, with follower copies on Brokers 1 and 2."},
    {"id": "producer", "name": "Producer", "text": "An application that sends events. Each record goes straight to the Leader of its partition."},
    {"id": "group-a", "name": "Consumer group A", "text": "One application, such as order processing, run as three consumers that share the partitions of orders."},
    {"id": "group-b", "name": "Consumer group B", "text": "A second application, such as analytics, reading the same topic independently. Reading doesn't remove records, so both groups can read every event."}
  ],
  "steps": [
    {"title": "The cluster at a glance", "body": "Kafka is a cluster of servers, called brokers, that store streams of events. Producers write events in, and consumers read them out. Above the brokers, a small group of KRaft controllers manages the cluster.", "sources": "§5, §9, §13", "highlight": [], "camera": "whole", "state": {}},
    {"title": "A topic is split into partitions", "body": "Events are grouped into topics. Here the topic is orders. It is split into three partitions (P0, P1 and P2), each an ordered log of records, so the data and the work are spread over the brokers.", "sources": "§12, §13", "highlight": ["partition-0", "partition-1", "partition-2"], "camera": "brokers", "state": {"focus": "partitions"}},
    {"title": "One Leader, and copies that follow it", "body": "Each partition has one Leader, which takes all its writes, and follower copies on the other brokers, which fetch from it. If a broker is lost, a copy that is up to date can take over.", "sources": "§7", "highlight": ["broker-1", "broker-2", "broker-3"], "camera": "brokers", "state": {"focus": "replication"}},
    {"title": "Producers write in, consumer groups read out", "body": "The producer sends each record to its partition's Leader. Two consumer groups read the same topic, each at its own pace. Reading doesn't remove a record, so both groups can read every event.", "sources": "§5, §13", "highlight": ["producer", "group-a", "group-b"], "camera": "flow", "state": {}}
  ]
}
```

## 2. Breaking Down the Definition: Core Characteristics

Every phrase in the definition captures a concrete architectural mechanism:

### 2.1 Distributed
Kafka runs across a cluster of multiple servers (**brokers**): `Broker 1`, `Broker 2`, `Broker 3`. Spreading data and leadership across brokers delivers scalability, fault tolerance, replication, and high availability.

### 2.2 Event Streaming Platform
Kafka continuously handles streams of real-time events (orders, payments, clicks, sensor readings, application logs)—continuous flow, not one-off batch file transfers.

### 2.3 Append-Only Log
This is Kafka's **most important concept**. Internally, Kafka appends records strictly at the end of log files without modifying existing entries:

```
Offset 0 -> Event A
Offset 1 -> Event B
Offset 2 -> Event C
```

Sequential writes give high throughput, strict partition ordering, and replayability. Two more things help with speed:
- **Page cache:** memory the operating system uses to keep recent file data.
- **Zero-copy (`sendfile`):** sending data from that cache to the network without extra copying (not used when TLS encryption is on).

### 2.4 Partitioned
A topic (`orders-topic`) is split into partitions (`Partition 0`, `Partition 1`, `Partition 2`) distributed across brokers. **Without partitions, Kafka cannot scale**—partitions drive parallel writes, parallel consumers, and distributed storage.

### 2.5 Immutable Events
Once written, **events are never updated**. Instead, a new state transition appends a new immutable event:

```
OrderCreated -> OrderPaid -> OrderShipped -> OrderDelivered
```

Together they form an immutable **event history**.

### 2.6 Consumers Read Independently
Kafka does **not** push messages to consumers or delete them once read. Consumers **pull** records and track their own offsets (`Read from Partition 1, Offset 500`), enabling replay, fault tolerance, multiple independent apps, and independent scaling.

### 2.7 Fault-Tolerant
Kafka can keep copies (**replicas**) of each partition on different brokers. If one broker fails, another with an up-to-date copy can take over.

## 3. The Simplest Accurate Analogy: Git for Streaming Events

Think of Kafka as **`Git for streaming events`**—built around the same immutable append philosophy.

**Where it stops:** Kafka has no branches or merges, old events expire, and a broker usually holds only some partitions, not a full copy.

| Git | Apache Kafka |
|---|---|
| Commit log | Event log |
| Immutable history | Immutable events |
| Replay commit history | Replay from any saved offset |
| Distributed repositories | Distributed brokers & replicated partitions |
| Append commits to branch | Append records to partition tail |

## 4. Kafka vs Traditional Message Queues

### Why "Queue" Definition Is Incomplete
Traditional message queues (`RabbitMQ`, `ActiveMQ`, `Amazon SQS`) follow: **`consume -> remove message`** (the queue tracks each message and removes it once the consumer confirms it is done).

Kafka follows: **`consume -> retain message`** (records stay persisted on disk until the retention policy expires them).

### Why "Pub-Sub" Definition Is Also Incomplete
"Pub-sub" explains **multiple subscribers**, but it completely misses Kafka's **replay**, **partitions**, **offsets**, **scalability model**, **consumer groups**, and **append-only storage architecture**.

| Comparison Axis | Apache Kafka (4.x) | Traditional Message Queues (RabbitMQ / SQS) |
|---|---|---|
| Delivery lifecycle | `consume -> retain message` (until retention/compaction) | `consume -> remove message` upon acknowledgement |
| Consumption model | Consumers **pull** batches by offset (`Partition 1, Offset 500`) | RabbitMQ normally **pushes** to consumers; SQS consumers **poll** for messages |
| Replay & multiple readers | Multiple independent groups read & rewind the exact same history | No replay once consumed; needs separate queues per consumer upfront |
| Routing model | Topic + partition key (`hash(key)`) | RabbitMQ: exchanges, wildcards and priorities. SQS standard queues: per-message delay up to 15 minutes |
| Slow consumer behavior | Consumer lags cleanly while events stay on disk | Unprocessed messages build up in the queue |
| Parallelism model | Group concurrency partitioned across topic partitions (or Share Groups, 4.2+: a newer group type where several consumers can share one partition) | Workers compete freely on a single queue |

## 5. When to Choose Kafka vs a Traditional Queue

- **Choose Apache Kafka when:** Multiple applications need the same immutable event stream, historical replay/audit matters, per-entity ordering at scale is required, or streams feed CDC/connect/analytics pipelines.
- **Choose a Traditional Message Queue (RabbitMQ / SQS) when:** You only need a straightforward work queue (run once, discard), priority queues or exchange/wildcard routing (RabbitMQ), or short per-message delays (SQS).

## 6. Common Misconceptions

| Myth | Reality |
|---|---|
| "Kafka is slow because it appends every event to disk." | **False.** Kafka writes sequentially, which disks handle far faster than random writes. Batching and the operating system's page cache help too. |
| "Kafka is just another queue or pub-sub bus." | **Incomplete.** Queue and pub-sub are partial behaviors emerging from Kafka's partitioned immutable append-only log. |
| "Kafka 4.x still needs ZooKeeper." | **Outdated.** ZooKeeper was completely removed in Kafka 4.0; KRaft manages cluster metadata natively. |

## 7. Concept Check & Review Questions

### Architecture-Level One-Liner for Interviews
> **Kafka is a distributed event streaming platform that uses partitioned append-only logs to provide scalable, fault-tolerant, replayable event processing.**

**Q1: Explain what Apache Kafka is and why 'queue' and 'pub-sub' are incomplete descriptions.**
Kafka is a distributed, fault-tolerant, append-only event streaming platform built around partitioned logs—like Git for streaming events. Calling it a queue misses retention after read (`consume -> retain`, not `consume -> remove`), and calling it pub-sub misses partitions, offsets, consumer groups, storage architecture, and time-travel replay.

**Q2: How does Kafka compare with traditional message queues like RabbitMQ or SQS?**
Traditional queues send messages to consumers and delete them once acknowledged, optimizing for complex routing and background job dispatch. Kafka writes immutable events to a durable partitioned log and lets independent consumers pull by offset at their own pace with replayability and high sustained throughput.

## Quick Revision Summary

- **Core identity:** `Distributed + Partitioned + Immutable Log` (analogy: **Git for streaming events**).
- **7 Pillars:** Distributed brokers · Continuous event streaming · Append-only log (`Offset 0 -> 1 -> 2`) · Partitions for scale · Immutable event history · Independent pull consumers · Fault tolerance through replicas.
- **Conceptual shift:** From `send message TO consumer` → `write event TO durable log`; from `consume -> remove` → `consume -> retain`.

**Next:** Chapter 3 defines the eight core terms precisely.

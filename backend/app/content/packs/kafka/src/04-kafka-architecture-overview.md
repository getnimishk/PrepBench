---
id: kafka-architecture-overview
title: Kafka Architecture Overview
summary: Understand Kafka architecture overview.
sources: §3, §4, §5, §7, §9, §10, §11, §13, §14, §15 · Apache Kafka 4.3 Architecture
---

## 1. High-Level Kafka 4.x Cluster Topology

Apache Kafka separates cluster responsibilities cleanly into a **Control Plane** (metadata & cluster coordination) and a **Data Plane** (partition storage, replication, and client I/O).

![Kafka end to end: a producer writes keyed records to a topic's partitions, each partition is replicated across three brokers, and two consumer groups read the same partitions independently with their own committed offsets](/assets/content/packs/kafka/kafka-big-picture.svg)

Inside the cluster itself, Kafka 4.x runs **exclusively in KRaft mode** (Apache ZooKeeper was completely removed in Kafka 4.0):

```
+-----------------------------------------------------------------------+
| CONTROL PLANE: KRaft Metadata Quorum (3 or 5 Controllers via Raft)   |
|   [Controller 1: ACTIVE] <--> [Controller 2: Standby] <--> [C3: Stby] |
|   Internal Log: __cluster_metadata (brokers, topics, leaders, ISR, ACL)|
+-----------------------------------------------------------------------+
                    ^ heartbeats & metadata replication
+-----------------------------------------------------------------------+
| DATA PLANE: Kafka Brokers (Example: `orders`, 3 partitions, RF=3)    |
|   Broker 1: orders-0 LEADER   | orders-1 follower | orders-2 follower |
|   Broker 2: orders-0 follower | orders-1 LEADER   | orders-2 follower |
|   Broker 3: orders-0 follower | orders-1 follower | orders-2 LEADER   |
|   Internal Topics: __consumer_offsets, __transaction_state            |
+-----------------------------------------------------------------------+
        ^ Produce straight to Leader              | Pull committed records
    Producers                                Consumer Groups
```

## 2. Control Plane: KRaft Controller Quorum (ZooKeeper-Free in 4.x)

- **What controllers manage:** Registered brokers, topic definitions, partition counts, leader assignments, In-Sync Replica sets (ISRs), ACLs, and feature flags (`metadata.version`).
- **KRaft vs legacy ZooKeeper:** Prior to Kafka 4.0, metadata lived externally in ZooKeeper. Kafka 4.x stores metadata internally in the **`__cluster_metadata`** Raft-replicated log managed by dedicated controller nodes.
- **Quorum sizing:** Production deployments run **3** (survives 1 failure) or **5** (survives 2 failures) dedicated controllers (`process.roles=controller`), isolated from data brokers (`process.roles=broker`). Combined mode (`broker,controller`) is convenient on a laptop but discouraged for production isolation.

## 3. Data Plane: Storage Segments, Page Cache & Replication

### Storage Engine
- Each partition maps to a `<topic>-<partition>` directory on broker disks.
- Logs split into immutable rolling **segment files** (`.log` data plus sparse `.index` / `.timeindex` lookup files).
- Kafka delegates caching to the **OS page cache**, avoiding JVM garbage collection pauses and using sequential writes plus zero-copy (`sendfile`) reads.

### Replication & Leader Election
- Every partition has **1 Leader** and **`RF - 1` Followers** spread across brokers (and racks/zones via `broker.rack`).
- Followers continuously pull new batches from the leader. Replicas staying caught up belong to the **In-Sync Replica set (ISR)**.
- A record is **committed** once every replica in the current ISR has persisted it—protecting committed records against broker failure as long as an ISR replica survives.

## 4. Client Flow & Ecosystem Integration

### How Clients Interact with the Cluster
1. **Bootstrap:** Producer or Consumer connects to any reachable broker (`bootstrap.servers`) to fetch current cluster metadata.
2. **Direct routing:** Clients send Produce and Fetch requests **directly to each partition's Leader broker**—there is no routing bottleneck.
3. **Group coordination:** Broker group coordinators divide partitions across Consumer Group members and store committed offsets in `__consumer_offsets`. Modern Kafka 4.x clusters also support the incremental broker-driven consumer protocol (`KIP-848`) and queue-style Share Groups (`4.2+`).

### Surrounding Platform Components

| Component | Architectural Role Around Brokers | Deployment Model |
|---|---|---|
| **Producer & Consumer Clients** | Core publish & pull APIs talking directly to partition leaders | Embedded in microservices |
| **Kafka Connect** | Declarative source/sink pipelines moving data between Kafka and DBs/lakes | Standalone or distributed Connect worker cluster |
| **Kafka Streams** | Stateful stream processing (`KStream`, `KTable`) backed by changelog topics | Java library running inside standard app instances |
| **Schema Registry** | Central contract store enforcing Avro / Protobuf / JSON compatibility | Sidecar / external service (Confluent ecosystem) |
| **Tiered Storage / MM2** | Offloads closed segments to object storage; mirrors streams across clusters/regions | Broker storage plugin / Connect-based replication |

## 5. Common Misconceptions

| Myth | Reality in Apache Kafka 4.x |
|---|---|
| "Clients connect through the KRaft controller to publish messages." | **False.** Dedicated controllers manage cluster metadata only; clients send produce/fetch traffic directly to **Brokers** leading the partitions. |
| "ZooKeeper is still needed in Kafka 4.x for cluster coordination." | **False.** ZooKeeper was completely removed in Kafka 4.0; KRaft is the sole metadata engine. |
| "Producers send to a load balancer that forwards writes to partition leaders." | **False.** Any broker answers metadata discovery once, and producers send batches straight to the partition leader. |

## 6. Architecture Check & Review Questions

**Q1: Summarize Kafka 4.x architecture end to end in 60 seconds.**
A Kafka 4.x cluster consists of a **KRaft controller quorum** (control plane managing `__cluster_metadata` via Raft, with no ZooKeeper) and **data brokers** (data plane storing partition `.log`/`.index` segments on OS page cache). Each partition has one leader and replicated followers tracked in an In-Sync Replica (ISR) set. Producers bootstrap metadata from any broker and send batches directly to partition leaders, while consumer groups pull committed records by offset tracked in `__consumer_offsets`.

**Q2: Why separate dedicated controllers from brokers in production?**
Isolating control-plane Raft consensus from heavy disk/network broker traffic prevents I/O spikes from disrupting controller heartbeats and enables independent upgrades and scaling.

## Quick Revision Summary

- **Control plane:** 3 or 5 KRaft controllers (`__cluster_metadata`); ZooKeeper removed in 4.0.
- **Data plane:** Brokers leading/following partition `.log` segments via OS page cache & ISR replication.
- **Client flow:** Bootstrap metadata → direct leader writes/fetches → group offsets in `__consumer_offsets`.
- **Ecosystem:** Connect (integration), Streams (JVM stream processing), Schema Registry (data contracts).

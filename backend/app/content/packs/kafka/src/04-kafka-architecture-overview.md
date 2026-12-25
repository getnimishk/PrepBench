---
id: kafka-architecture-overview
title: Kafka Architecture Overview
summary: How brokers and controllers work together, and what happens when a broker fails.
sources: §3, §4, §5, §7, §9, §10, §11, §13, §14, §15 · Apache Kafka 4.3 Architecture
---

## 1. High-Level Kafka 4.x Cluster Topology

Apache Kafka splits the work of a cluster into two parts:
- **Control plane:** the **controllers**, which keep track of the cluster: its brokers, its topics and who leads each partition.
- **Data plane:** the **brokers**, which store the records and serve producers and consumers.

This is the small cluster from Chapter 2 again, now with its inner parts. Go through the steps to see who decides, who stores the records, and what happens when a broker fails.

```scene
{
  "id": "kafka-cluster",
  "layout": "kafka-cluster",
  "title": "Inside a small Kafka cluster",
  "note": "This is the same cluster as in Chapter 2, opened up. It is an example: which controller is active, which broker is the coordinator and which copy takes over could all be different. Each follower fetches straight from the Leader, not from the broker next to it. Not drawn: files on disk, and tools around Kafka such as Connect, which sections 3 and 4 cover.",
  "fallback": {"src": "/assets/content/packs/kafka/kafka-big-picture.svg", "alt": "Kafka end to end: a producer writes keyed records to a topic's partitions, each partition is replicated across three brokers, and two consumer groups read the same partitions independently with their own committed offsets"},
  "sources": "§5, §7, §9, §12",
  "data": {"leaders": [1, 2, 3], "activeController": 1, "coordinator": 3, "groups": [{"part": "group-a", "consumers": 3}], "failover": {"broker": 1, "partition": 0, "newLeader": 2}},
  "captions": {"cluster": "Data plane: 3 brokers", "clusterShort": "Brokers", "topic": "Topic: orders", "broker": "Broker", "leader": "Leader", "follower": "Follower", "lost": "Offline", "down": "down", "controller": "Controller", "active": "(active)", "standby": "(standby)", "quorum": "Control plane: KRaft controllers", "metadata": "__cluster_metadata", "offsets": "__consumer_offsets", "producer": "PRODUCER", "producerSub": "(application)", "controlPlane": "Control plane", "controlPlaneText": "Decides: which brokers are alive, and who leads each partition.", "dataPlane": "Data plane", "dataPlaneText": "Does the work: stores the records and serves producers and consumers.", "group-a": "CONSUMER GROUP", "group-aShort": "GROUP", "group-aSub": "(3 consumers)"},
  "illustration": {"title": ["INSIDE A ", "KAFKA CLUSTER"], "subtitle": "Who decides, who stores, who takes over", "definition": "Controllers decide, brokers do the work, and applications talk only to brokers.", "legend": [{"mark": "leader", "text": "Leader"}, {"mark": "follower", "text": "Follower"}, {"mark": "copy", "text": "In-sync copy (in the ISR)"}, {"mark": "replication", "text": "Followers copying the Leader"}, {"mark": "flow", "text": "Records written"}, {"mark": "consume", "text": "Records read"}, {"mark": "commit", "text": "Offsets committed"}, {"mark": "heartbeat", "text": "Broker heartbeats"}], "glossary": [{"term": "Metadata log", "text": "__cluster_metadata: the controllers' record of every change to the cluster."}, {"term": "ISR", "text": "The copies that are caught up with the Leader. Only these can take over."}, {"term": "Group coordinator", "text": "The broker that looks after a consumer group and saves its offsets."}, {"term": "Heartbeat", "text": "A regular message from a broker to the controller that says it is alive."}]},
  "cameras": [
    {"key": "whole", "label": "Overview"},
    {"key": "controllers", "label": "Control plane"},
    {"key": "brokers", "label": "Data plane"},
    {"key": "flow", "label": "Clients"}
  ],
  "parts": [
    {"id": "controller-1", "name": "Controller 1 (active)", "text": "The active controller. It makes the decisions, such as who leads each partition."},
    {"id": "controller-2", "name": "Controller 2 (standby)", "text": "A standby with its own copy of the metadata log, ready to take over."},
    {"id": "controller-3", "name": "Controller 3 (standby)", "text": "Another standby. Two of the three controllers must be running, so the cluster can lose one."},
    {"id": "metadata-log", "name": "Metadata log (__cluster_metadata)", "text": "The record of every change to the cluster: its brokers, topics, Leaders and ISRs. Each controller keeps it on disk."},
    {"id": "broker-1", "name": "Broker 1", "text": "Leads P0 and keeps follower copies of P1 and P2. This is the broker that fails in step 6."},
    {"id": "broker-2", "name": "Broker 2", "text": "Leads P1 and keeps follower copies of P0 and P2. It takes over P0 in step 7."},
    {"id": "broker-3", "name": "Broker 3", "text": "Leads P2 and keeps follower copies of P0 and P1. Here it is also the consumer group's coordinator."},
    {"id": "partition-0", "name": "Partition P0 (orders-0)", "text": "Its Leader is on Broker 1, until that broker fails and Broker 2 takes over."},
    {"id": "partition-1", "name": "Partition P1 (orders-1)", "text": "Its Leader is on Broker 2, with follower copies on Brokers 1 and 3."},
    {"id": "partition-2", "name": "Partition P2 (orders-2)", "text": "Its Leader is on Broker 3, with follower copies on Brokers 1 and 2."},
    {"id": "consumer-offsets", "name": "Committed offsets (__consumer_offsets)", "text": "An internal topic where the coordinator saves how far the group has read. Like any topic it can have copies on other brokers; they are not drawn here."},
    {"id": "producer", "name": "Producer", "text": "Asks any broker who leads each partition, then sends records straight to those Leaders."},
    {"id": "group-a", "name": "Consumer group", "text": "Three consumers sharing three partitions, so each one reads one partition."}
  ],
  "steps": [
    {"title": "Two halves of a cluster", "body": "The controllers at the top are the control plane: they decide. The brokers below are the data plane: they store records and serve them. Producers and consumers talk only to brokers, never to the controllers.", "sources": "§5, §7, §9", "highlight": [], "camera": "whole", "state": {}},
    {"title": "Controllers share one log", "body": "One controller is active and the others are standbys. Every change to the cluster, such as a new Leader, is written to the metadata log, __cluster_metadata, and each controller keeps it. Most of the controllers must be running: two out of three here.", "sources": "§9", "highlight": ["metadata-log"], "camera": "controllers", "state": {"show": ["heartbeat"]}},
    {"title": "Leaders, followers and the ISR", "body": "Each partition has one Leader, and followers that fetch every new record from it. The copies that are caught up form the ISR, the in-sync replicas. Here all three copies of every partition are in sync.", "sources": "§7", "highlight": [], "camera": "brokers", "state": {"show": ["replication"]}},
    {"title": "Producers go straight to the Leader", "body": "The producer first asks any broker who leads each partition. Then it sends each record straight to that partition's Leader. Nothing sits in between.", "sources": "§5", "highlight": ["producer"], "camera": "flow", "state": {"show": ["produce"]}},
    {"title": "Consumers read, then save their place", "body": "Three consumers share three partitions, so each reads one. As they go, they commit their offsets to the group's coordinator, which is one of the brokers. It saves them in the internal topic __consumer_offsets.", "sources": "§5, §12", "highlight": ["group-a", "consumer-offsets"], "camera": "flow", "state": {"show": ["consume", "commit"]}},
    {"title": "Broker 1 fails", "body": "Every broker sends heartbeats to the controller. When Broker 1 stops, the controller counts it as offline and its copies leave the ISR. P0 has lost its Leader, but Brokers 2 and 3 still have in-sync copies.", "sources": "§7", "highlight": [], "camera": "brokers", "state": {"show": ["replication", "heartbeat"], "down": true}},
    {"title": "Another copy takes over", "body": "The active controller picks a new Leader for P0 from the ISR, here Broker 2, and records it in the metadata log. The producer and the consumer learn about the change and carry on with Broker 2. Committed records are safe, because every in-sync copy already had them.", "sources": "§5, §7, §9", "highlight": ["broker-2"], "camera": "flow", "state": {"show": ["replication", "produce", "consume", "heartbeat"], "down": true, "elected": true}}
  ]
}
```

Kafka 4.x runs **exclusively in KRaft mode** (Apache ZooKeeper was completely removed in Kafka 4.0). Here is how the `orders` topic could be spread over three brokers, with 3 partitions and 3 copies of each:

```
            orders-0    orders-1    orders-2
Broker 1    LEADER      follower    follower
Broker 2    follower    LEADER      follower
Broker 3    follower    follower    LEADER
```

Each broker leads one partition and keeps copies of the other two, so the work is shared and no partition depends on a single broker.

## 2. Control Plane: KRaft Controller Quorum (ZooKeeper-Free in 4.x)

- **What controllers manage:** Registered brokers, topic definitions, partition counts, leader assignments, In-Sync Replica sets (ISRs), and ACLs (access rules).
- **Raft:** the method controllers use to agree on every change. One controller is **active**; the others are standbys that hold the same metadata log, **`__cluster_metadata`**, and can take over.
- **Quorum:** the majority of controllers that must be running for the cluster to accept metadata changes.
- **Quorum sizing:** Production deployments typically run **3** (survives 1 failure) or **5** (survives 2 failures) dedicated controllers (`process.roles=controller`), isolated from data brokers (`process.roles=broker`). Combined mode (`broker,controller`) is convenient on a laptop but should be avoided in critical deployments.

### ZooKeeper vs. KRaft

| Question | With ZooKeeper | With KRaft |
|---|---|---|
| Where does cluster metadata live? | In a separate ZooKeeper system | Inside Kafka, in `__cluster_metadata` |
| What do you run? | Kafka brokers and ZooKeeper servers | Kafka brokers and Kafka controllers |
| Which Kafka versions? | Versions before 4.0 | The only option from 4.0 |
| How do you upgrade to 4.x? | Move the 3.x cluster to KRaft first | Upgrade directly from 3.3 or later (software and metadata version) |

## 3. Data Plane: Storage Segments, Page Cache & Replication

### Storage Engine
- Each partition maps to a `<topic>-<partition>` directory on broker disks.
- Each log is split into **segment files** (`.log` data plus small `.index` / `.timeindex` lookup files). Kafka writes to the newest segment; older, closed segments are not written to again.
- Kafka delegates caching to the **OS page cache**, reducing pauses from Java memory clean-up (garbage collection), and uses sequential writes plus zero-copy (`sendfile`) reads.

### Replication & Leader Election
- Every partition has **1 Leader** and **`RF - 1` Followers** spread across brokers.
- Followers continuously pull new batches from the leader. Replicas staying caught up belong to the **In-Sync Replica set (ISR)**.
- A record is **committed** once every replica in the current ISR has it in its log—protecting committed records against broker failure as long as an ISR replica survives.

### What happens when a broker fails
1. Broker 1 leads `orders-0` and fails.
2. The active controller picks a new Leader for `orders-0` from the in-sync copies, say Broker 2.
3. Clients learn about the change and carry on with Broker 2, after a short pause.
4. When Broker 1 returns, it copies what it missed and then rejoins the ISR as a follower.

## 4. Client Flow & Ecosystem Integration

### How Clients Interact with the Cluster
1. **Bootstrap:** Producer or Consumer connects to any reachable broker (`bootstrap.servers`) to fetch current cluster metadata.
2. **Direct routing:** Producers send **directly to each partition's Leader broker**. Consumers also read from the Leader by default, though they can be set up to read from followers. No proxy sits in between.
3. **Group coordination:** Broker group coordinators divide partitions across Consumer Group members and store committed offsets in `__consumer_offsets`.

### Surrounding Platform Components

| Component | Architectural Role Around Brokers | Deployment Model |
|---|---|---|
| **Producer & Consumer Clients** | Core publish & pull APIs talking directly to partition leaders | Embedded in microservices |
| **Kafka Connect** | Declarative source/sink pipelines moving data between Kafka and DBs/lakes | Standalone or distributed Connect worker cluster |
| **Kafka Streams** | Stateful stream processing (`KStream`, `KTable`) backed by changelog topics | Java library running inside standard app instances |
| **Schema Registry** | Central contract store enforcing Avro / Protobuf / JSON compatibility | Separate service from Confluent; not part of Apache Kafka |
| **Tiered Storage** | Moves closed segments to remote storage such as S3 | Broker feature; needs a storage plugin that Kafka doesn't include |
| **MirrorMaker 2** | Copies topics from one cluster to another, such as across regions | Runs on Kafka Connect |

## 5. Common Misconceptions

| Myth | Reality in Apache Kafka 4.x |
|---|---|
| "Clients connect through the KRaft controller to publish messages." | **False.** Dedicated controllers manage cluster metadata only; clients send produce/fetch traffic directly to **Brokers** leading the partitions. |
| "ZooKeeper is still needed in Kafka 4.x for cluster coordination." | **False.** ZooKeeper was completely removed in Kafka 4.0; KRaft is the sole metadata engine. |
| "Producers send to a load balancer that forwards writes to partition leaders." | **False.** Any broker can tell clients who leads each partition, and clients refresh this when Leaders change. Producers then send batches straight to the Leader. |

## 6. Architecture Check & Review Questions

**Q1: Summarize Kafka 4.x architecture end to end in 60 seconds.**
A Kafka 4.x cluster consists of a **KRaft controller quorum** (control plane managing `__cluster_metadata` via Raft, with no ZooKeeper) and **data brokers** (data plane storing partition `.log`/`.index` segments and serving them through the OS page cache). Each partition has one leader and replicated followers tracked in an In-Sync Replica (ISR) set. Producers bootstrap metadata from any broker and send batches directly to partition leaders, while consumer groups pull committed records by offset tracked in `__consumer_offsets`.

**Q2: Why separate dedicated controllers from brokers in production?**
Isolating control-plane Raft consensus from heavy disk/network broker traffic prevents I/O spikes from disrupting controller heartbeats and enables independent upgrades and scaling.

**Q3: Broker 2 leads `orders-1` and fails. What happens, and are committed records lost?**
The active controller picks a new Leader for `orders-1` from its in-sync copies, and clients switch to it after a short pause. Committed records are safe, because every in-sync copy already had them, as long as at least one of those copies is still running.

## Quick Revision Summary

- **Control plane:** 3 or 5 KRaft controllers (`__cluster_metadata`); ZooKeeper removed in 4.0.
- **Data plane:** Brokers leading/following partition `.log` segments via OS page cache & ISR replication.
- **Client flow:** Bootstrap metadata → direct leader writes, leader reads by default → group offsets in `__consumer_offsets`.
- **Broker failure:** The controller picks a new Leader from the in-sync copies, and clients switch to it.
- **Ecosystem:** Connect (integration), Streams (JVM stream processing), Schema Registry (data contracts, from Confluent).

**Next:** Chapter 5 starts a small Kafka cluster on your own machine, so you can see all of this working.

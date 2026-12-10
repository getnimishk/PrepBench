---
id: kafka-record-structure
title: Kafka Record Structure
summary: Understand Key, Value, Headers, Timestamp, and Partition on a Kafka record, and trace how one record travels from ProducerRecord through wire batching and broker logs to ConsumerRecord.
sources: §1, §2, §3, §8, §9 · Apache Kafka 4.3 Record Format (Magic v2) & Client Flow
---

## 1. Anatomy of a Kafka Record (Every Field Unpacked)

Every event published into Kafka is called a **record** (or message). Rather than a flat blob of JSON, a Kafka record is a small typed envelope splitting **business payload**, **routing/compaction key**, **transport metadata headers**, and **log coordinates**.

Crucially, **brokers treat `Key`, `Value`, and `Header` values as opaque `byte[]` arrays**—Kafka brokers do not inspect JSON fields or run schema validation on the critical write path. Instead, serialization happens inside the producer, and deserialization happens inside the consumer.

What changes across a record's life is **who fills in each field**:
- **Supplied by Producer (`ProducerRecord`):** `Topic`, optional `Partition`, optional `Timestamp`, optional `Key`, optional `Value`, and `Headers`.
- **Assigned/Normalized by Leader Broker on Append:** immutable monotonic **`Offset`**, confirmed **`Partition`**, and broker **`LogAppendTime`** (when configured).
- **Delivered to Consumer (`ConsumerRecord`):** every client field plus broker-assigned `Partition` and `Offset`.

| Field | Who Sets It? | Nullable? | Role in Kafka |
|---|---|---|---|
| **Topic** | Producer (`ProducerRecord`) | No | Logical target stream name (for example `orders.lifecycle`). |
| **Key** | Producer (Serializer -> `byte[]`) | Yes (`null` allowed) | Determines target partition (`hash(key) % N`) and deduplicates compacted topics (`cleanup.policy=compact`). |
| **Value** | Producer (Serializer -> `byte[]`) | Yes (`null` = tombstone) | Actual event body (Avro, Protobuf, JSON, bytes). A `null` value with a non-null key acts as a **tombstone** deleting that key in compaction. |
| **Headers** | Producer / Interceptors / Kafka Streams | Empty by default | Ordered `(string key, byte[] value)` metadata pairs (`traceparent`, `schema-version`, `retry-count`, `dlq-reason`) readable without decoding `Value`. |
| **Timestamp** | Producer (`CreateTime`) or Broker (`LogAppendTime`) | Auto-filled if omitted | `64-bit` epoch ms governing `.timeindex` seeks (`offsetsForTimes`), log retention expiry (`retention.ms`), and stream windowing. |
| **Partition** | Producer (explicit or Partitioner) -> Broker logs | Auto-selected if omitted | Physical append-only lane (`0..N-1`) holding strict append order. |
| **Offset** | **Leader Broker only** (on append) | N/A on `ProducerRecord` | Monotonic per-partition integer (`0, 1, 2...`). Never exists until committed to a partition log. |

## 2. ProducerRecord -> Wire RecordBatch -> ConsumerRecord

Before moving down the network wire, Kafka does **not** frame and compress records individually. Kafka's modern message format (**Magic v2**) groups records destined for the same partition into a **`RecordBatch`**:

- **Batch-level envelope:** Compression codec (`lz4`, `zstd`, `snappy`), `TimestampType` bit, producer ID/epoch/sequence (for idempotence), base offset, base timestamp, and a **single `CRC32C` checksum** over the batch.
- **Compact per-record encoding:** Each entry inside the batch stores varint **offset delta** and **timestamp delta** relative to the batch base rather than repeating full `64-bit` numbers.
- **Zero-copy handoff:** Because brokers keep the `RecordBatch` compressed and opaque in the **OS Page Cache**, a batch compressed once by the producer stays compressed through disk append, follower replication, and `Consumer.poll()`!

![Inside a Kafka Record (Magic v2): comparing fields supplied on ProducerRecord, packed into a compressed RecordBatch for Leader append, and exposed on ConsumerRecord](/assets/content/packs/kafka/kafka-record-anatomy.svg)

**Notice two sharp boundaries in the diagram above:**
1. **`Offset` is born on the Leader Broker:** A `ProducerRecord` never has an offset. Only after the broker appends the batch and replies (`RecordMetadata`) does the producer learn `partition` and `offset`.
2. **`Headers` sit outside `Value`:** Sidecars, dead-letter handlers, tracing middleware, and schema routers can inspect `Headers` without paying CPU cost to parse or deserialize a corrupt `Value` payload.

## 3. End-to-End Lifecycle: How a Record Travels Through Kafka

Answering the classic interview question *"What happens after I call `producer.send(record)`?"* means tracing **6 concrete hops**:

![End-to-End Journey: 6 hops from Producer.send() and Serialize, through Partitioner and RecordAccumulator batching, across TCP to Leader Broker append and ISR replication, to Consumer.poll()](/assets/content/packs/kafka/kafka-record-journey.svg)

### Step-by-Step Wire Walkthrough
1. **Metadata Check & Interceptors (`App Thread`):** `producer.send()` invokes optional `ProducerInterceptor` hooks (often injecting tracing headers) and checks cached cluster metadata. *Hidden gotcha:* if the topic's partition metadata is missing, the caller's thread blocks up to `max.block.ms` fetching metadata before buffering anything.
2. **Serialization:** `key.serializer` and `value.serializer` convert objects (such as an order POJO/JSON/Avro) into raw `byte[]` arrays—keeping `Headers` intact.
3. **Partitioner Selection:** If the caller specified an explicit `partition`, Kafka uses it directly. If a non-null `Key` exists, the default partitioner computes **`murmur2(keyBytes) % partitionCount`** so identical keys share one partition. If `Key` is `null`, **sticky batching** picks a partition and fills that partition's batch before rotating.
4. **`RecordAccumulator` & Background `Sender` (`I/O Thread`):** Records wait in a per-partition memory queue until either **`batch.size`** fills or **`linger.ms`** expires. The background `Sender` thread compresses eligible batches per destination broker and transmits pipelined `ProduceRequest` frames straight to each partition's **Leader Broker**.
5. **Leader Append, Offset Assignment & ISR Replication:** The partition leader verifies the batch `CRC32C` and producer sequence, assigns contiguous per-partition **`Offsets`**, appends sequentially to the active `.log` segment in OS page cache (updating sparse `.index` and `.timeindex`), and streams the batch to Follower replicas. Once the In-Sync Replicas (`ISR`) acknowledge persistence, the leader advances the **High Watermark (`HW`)** and returns `RecordMetadata` to the producer (`acks=all`).
6. **Consumer `poll()`, Deserialization & Commit:** A consumer in a `Consumer Group` sends `FetchRequest` directly to the partition leader for committed offsets (`<= HW`). The client decompresses the `RecordBatch`, builds `ConsumerRecord` objects (`topic, partition, offset, timestamp, headers, key, value`), runs deserializers, lets application logic inspect `Headers` and payload, and commits the next unread **`Consumer Offset`** (`last + 1`) to `__consumer_offsets`.

## 4. Production Deep Dive: Key Nulls, Headers, and Timestamps

### Key Patterns (Normal Key vs Null Key vs Tombstone)
- **Normal (`key != null`, `value != null`):** Ordered per key, compacted to latest value per key when `cleanup.policy=compact` is enabled.
- **Unkeyed (`key == null`, `value != null`):** Load-balanced via sticky batching for maximum throughput when event order does not matter (and fails on compacted topics).
- **Tombstone (`key != null`, `value == null`):** Signals deletion of that `key` in a compacted log; retained for `delete.retention.ms` so consumers observe the delete before log compaction purges it.

### Headers in Real Production Pipelines
- **Distributed tracing:** Propagate W3C `traceparent` / `correlation-id` across async microservices without polluting every Avro/Protobuf domain schema.
- **Dead-Letter Queues (DLQ) & Retries:** Attach `dlq-original-topic`, `dlq-original-partition`, `dlq-original-offset`, `dlq-exception`, and `retry-attempt` so replay workers handle failures cleanly without re-parsing broken bytes.
- **Keep headers small:** Headers replicate on every record and do not pass Schema Registry validation—never cram large arrays or multi-KB payloads into headers.

### Choosing `CreateTime` vs `LogAppendTime`

| Setting (`message.timestamp.type`) | Who Sets Timestamp? | Strengths | Failure Mode / Watch-Out |
|---|---|---|---|
| **`CreateTime`** *(default)* | Producer SDK when building `ProducerRecord` (preserved through MirrorMaker / pipelines) | Preserves true event-time for stream windowing and late-event joins | Producer clock skew or stale backfills skew `.timeindex` seeks (`offsetsForTimes`) and trigger premature `retention.ms` deletion on old timestamps. |
| **`LogAppendTime`** | Leader Broker overwrites timestamp at append time | Monotonically aligns timestamps with broker disk clock, protecting predictable `retention.ms` cleanup and offset-by-time seeks | Loses original producer generation time and creates extra batch re-compression/CPU work on brokers receiving producer batches. |

## 5. Inspecting Live Record Fields via Kafka CLI

Never guess what landed inside a partition—print `Partition`, `Offset`, `Timestamp`, `Headers`, `Key`, and `Value` directly with `kafka-console-producer.bat` and `kafka-console-consumer.bat`:

```powershell
# Produce a record containing Headers, Key, and Value (tab/colon delimited)
# Double quotes make `t a real tab; headers.delimiter and key.separator default to a tab
echo "trace-id:req-987,source:checkout`tORDER-101`t{`"status`":`"PAID`"}" |
  kafka-console-producer.bat --bootstrap-server localhost:9092 --topic orders.lifecycle `
    --property parse.headers=true --property parse.key=true

# Consume and print EVERY envelope field + broker-assigned coordinates
kafka-console-consumer.bat --bootstrap-server localhost:9092 --topic orders.lifecycle --from-beginning `
  --property print.partition=true --property print.offset=true `
  --property print.timestamp=true --property print.headers=true `
  --property print.key=true --property print.value=true
```

## 6. Common Misconceptions

| Myth | Reality in Apache Kafka 4.x |
|---|---|
| "Brokers parse record JSON values and read Headers before storing messages." | **False.** Brokers treat `Key`, `Value`, and `Header` values as raw opaque `byte[]`—only framing, CRC32C, `Offset`, and `LogAppendTime` (if enabled) happen on the broker. |
| "`ProducerRecord` carries the Kafka `Offset` before `send()` finishes." | **False.** Offsets belong strictly to the partition log and are assigned only by the **Partition Leader Broker** at append time. |
| "Kafka deletes expired segments based on when the consumer read the message." | **False.** Time retention (`retention.ms`) compares against the segment's largest record **Timestamp** (`CreateTime` or `LogAppendTime`), completely independent of consumer reads. |
| "Schema Registry schema IDs are stored in Kafka Headers automatically." | **False.** Confluent wire framing prepends `0x00 + 4-byte schemaId` inside the `Value` (or `Key`) payload itself—not inside Kafka `Headers` unless explicitly wired by middleware. |

## 7. Concept Check & Quick Revision Summary

**Q1: Why are Kafka `Headers` useful if `Value` already holds JSON or Avro?**
`Headers` carry envelope metadata (`traceparent`, routing flags, DLQ diagnostics) outside the serialized payload so proxies, consumers, and error handlers inspect them **without deserializing `Value`** or breaking downstream domain schemas.

**Q2: When does `CreateTime` cause surprising data loss with `retention.ms`?**
If a producer replays historical events carrying 14-day-old `CreateTime` timestamps into a topic with a 7-day `retention.ms`, Kafka sees the segment's max timestamp is already older than 7 days and deletes the segment on its next cleanup pass—even though the records were just produced (`LogAppendTime` prevents that when ingestion-time retention is required).

### Quick Revision Summary
- **`ProducerRecord` fields:** `Topic`, nullable `Key` (routing/compaction), nullable `Value` (`null` = tombstone), `Headers` (`k: byte[]`), `Timestamp`, optional `Partition`.
- **Broker-assigned:** Immutable per-partition `Offset`, confirmed `Partition`, optional `LogAppendTime`, plus High Watermark commit after ISR replication.
- **6-hop flow:** `Producer.send()` -> `Serializer` & `Interceptors` -> `Partitioner` -> `RecordAccumulator` (`RecordBatch`) -> Leader `.log` & ISR `HW` -> `Consumer.poll()` & commit `Consumer Offset`.

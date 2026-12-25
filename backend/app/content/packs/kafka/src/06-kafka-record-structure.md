---
id: kafka-record-structure
title: Kafka Record Structure
summary: What a Kafka record contains, who fills in each field, and how one record travels from producer to consumer.
sources: §1, §2, §3, §8, §9, §10, §17, §21 · Apache Kafka 4.3 Record Format & Client Flow
---

## 1. Anatomy of a Kafka Record

Every event in Kafka is stored as a **record** (or message). Here is one from the `orders` topic:

```
Topic:      orders
Partition:  2
Offset:     1
Timestamp:  2026-12-25 10:15:00
Headers:    trace-id = req-987
Key:        ORDER-101
Value:      {"status": "PAID"}
```

**The mental model:** think of a parcel. The **Value** is what's inside, the **Key** decides which lane it travels in, the **Headers** are labels on the outside, and the **Partition and Offset** are its address in Kafka.

**The half-truth:** "Kafka stores my JSON." Kafka stores **bytes**. The producer turns your objects into bytes (serialization) and the consumer turns them back (deserialization). Brokers never look inside the Key, Value or Header values.

Different parts of the record are filled in at different times:
- **By the producer:** Topic, Key, Value and Headers. It also sets the Timestamp and chooses the Partition if you don't.
- **By the Leader broker:** the **Offset**, when it appends the record to its log. It also replaces the Timestamp if the topic uses `LogAppendTime`.
- **What the consumer receives:** all of these fields together.

| Field | Who sets it? | Can it be empty? | What it does |
|---|---|---|---|
| **Topic** | Producer | No | Names the stream, such as `orders`. |
| **Key** | Producer | Yes (`null`) | Decides the partition, so records with the same key stay together. Also used by compacted topics, which keep the latest value per key. |
| **Value** | Producer | Yes (`null` = tombstone) | The event itself, such as JSON, Avro or Protobuf. |
| **Headers** | Producer | Yes | Extra labels, such as a trace ID or retry count. |
| **Timestamp** | Producer (`CreateTime`) or broker (`LogAppendTime`) | Filled in for you | Used for retention, finding records by time, and time windows. |
| **Partition** | Producer: you choose it, or the partitioner does | Filled in for you | The log this record is written to. |
| **Offset** | **Leader broker only** | Not known when you send | The record's position in its partition. |

## 2. One Record, Three Forms

![Inside a Kafka Record (Magic v2): comparing fields supplied on ProducerRecord, packed into a compressed RecordBatch for Leader append, and exposed on ConsumerRecord](/assets/content/packs/kafka/kafka-record-anatomy.svg)

1. **`ProducerRecord`:** what your application creates. It has no offset yet.
2. **`RecordBatch`:** what travels over the network and is stored on disk. The producer groups records for the same partition and can compress them together, so many records cost little more than one.
3. **`ConsumerRecord`:** what your consumer receives, now with its partition and offset.

**Two things to notice in the picture:**
- **The offset is born on the Leader.** The producer learns it only from the broker's reply (`RecordMetadata`).
- **Headers sit outside the Value.** Your code can read a label without decoding the event.

## 3. End-to-End Lifecycle: How a Record Travels Through Kafka

This answers a classic interview question: *"What happens after I call `producer.send(record)`?"*

![End-to-End Journey: 6 hops from Producer.send() and Serialize, through Partitioner and RecordAccumulator batching, across TCP to Leader Broker append and ISR replication, to Consumer.poll()](/assets/content/packs/kafka/kafka-record-journey.svg)

### Follow ORDER-101 through six steps
1. **Send and serialize:** the producer finds out which partitions `orders` has, then turns the Key and Value into bytes. If it can't get that information, `send()` waits for up to `max.block.ms`.
2. **Choose the partition:** if you named a partition, that one is used. Otherwise a hash of the Key decides, so ORDER-101 always goes to the same partition while the partition count stays the same. With no Key, the producer fills a batch for one partition and then moves on to another.
3. **Wait in a batch:** the record is added to a batch for its partition and compressed if `compression.type` is set. The batch is sent when it's full (`batch.size`) or when `linger.ms` runs out.
4. **Append on the Leader:** the Leader checks the batch, gives each record the next offset and appends the batch to its log.
5. **Copy and commit:** followers fetch the batch from the Leader. Once every in-sync replica has it in its log, the record is **committed** and the **High Watermark** moves past it. With `acks=all`, the producer gets its reply at this point.
6. **Poll and commit the place:** the consumer reads committed records, which are those **below** the High Watermark. It turns the bytes back into objects, your code processes the record, and the group commits the **next** offset to read (last + 1).

**Don't mix up the two commits:** a **committed record** is safely copied to the in-sync replicas. A **committed offset** is a consumer group's saved place.

### Under the hood
- **Interceptors:** optional code that runs first in `send()`, often used to add tracing headers.
- **Hash:** the default partitioner uses `murmur2(key bytes) % partition count`.
- **Checksum:** each batch carries a `CRC32C` checksum, so the broker can detect damaged data.
- **Small numbers:** inside a batch, each record stores its offset and timestamp as a small difference from the start of the batch.
- **Compression:** with the topic's default setting (`compression.type=producer`), the batch stays compressed on the broker and the consumer decompresses it.

## 4. Keys, Headers and Timestamps in Practice

### Three key patterns
- **Key and Value:** the normal case. Records with the same Key stay together, and a compacted topic keeps the latest value for each Key.
- **No Key:** records are spread over partitions. Use it when order doesn't matter. A compacted topic rejects records without a Key.
- **Key with a `null` Value:** a **tombstone**. On a compacted topic it means "delete this Key". It is kept for `delete.retention.ms` (1 day by default), so consumers have time to see the delete.

### Using headers well
- **Tracing:** carry a `traceparent` or `correlation-id` from one service to the next without changing the event itself.
- **Failed records:** when moving a record to a dead-letter topic, add headers such as the original topic, partition, offset and error.
- **Broken values:** if the Value can't be decoded, `poll()` fails before your code gets the record. Read the Value as raw bytes when you need to handle broken records yourself.
- **Keep them small:** headers are stored and copied with every record.

### Choosing `CreateTime` or `LogAppendTime`
- **A clock that is ahead:** by default, the broker rejects a `CreateTime` more than 1 hour in the future (`message.timestamp.after.max.ms`).
- **Old events:** by default there is no limit on how old a `CreateTime` can be, so replayed events are accepted and may then be deleted early.

| Setting (`message.timestamp.type`) | Who sets the time? | Good for | Watch out for |
|---|---|---|---|
| **`CreateTime`** *(default)* | Producer | Knowing when the event was created, and time windows in stream processing | Old timestamps can make retention delete replayed data early. |
| **`LogAppendTime`** | Leader broker, when it appends the record | Predictable retention and finding records by arrival time | The producer's original time is lost. If you need it, put it in the Value or a header. |

## 5. See the Fields Yourself

This uses the `orders` topic from Chapter 5. First, send a record with a header, a Key and a Value:

```powershell
# Double quotes make `t a real tab, which separates headers, key and value by default
echo "trace-id:req-987,source:checkout`tORDER-101`t{`"status`":`"PAID`"}" |
  kafka-console-producer.bat --bootstrap-server localhost:9092 --topic orders `
    --reader-property parse.headers=true --reader-property parse.key=true
```

Then print every field:

```powershell
kafka-console-consumer.bat --bootstrap-server localhost:9092 --topic orders --from-beginning `
  --formatter-property print.partition=true --formatter-property print.offset=true `
  --formatter-property print.timestamp=true --formatter-property print.headers=true `
  --formatter-property print.key=true --formatter-property print.value=true
```

Your earlier records from Chapter 5 appear too, without headers. Press `Ctrl+C` to stop.

## 6. Common Misconceptions

| Myth | Reality in Apache Kafka 4.x |
|---|---|
| "Brokers read my JSON before storing it." | **False.** Keys, Values and Header values are just bytes to a broker. |
| "The producer sets the offset." | **False.** The Leader broker assigns it when it appends the record. |
| "Kafka deletes a record after it has been read." | **False.** Time-based retention compares `retention.ms` with the **newest timestamp in a segment**. Reading makes no difference. |
| "A consumer can read a record as soon as the Leader has it." | **False.** It must be below the High Watermark, so every in-sync replica has it. |
| "Schema Registry puts the schema ID in the headers." | **Not by default.** Confluent's serializers normally put it at the start of the Key or Value bytes. |

## 7. Check Your Understanding

**Q1: Why use Headers if the Value already holds JSON or Avro?**
Headers carry information *about* the event, such as a trace ID or retry count. Your code can read them without decoding the Value, and the event's own schema doesn't have to change.

**Q2: You replay 14-day-old events into a topic with 7-day retention. What can go wrong?**
With `CreateTime`, the records keep their old timestamps. Kafka can see a segment whose newest record is already older than 7 days and delete it soon after you wrote it. `LogAppendTime` avoids this, because the timestamps show when the records arrived.

**Q3: Two records have the same Key. What else must be true for them to stay in order?**
They must land in the same partition, so the partition count must not change between them and nobody may send one to a different partition by hand. They must also be sent in the right order: two separate producers give no guarantee about which record arrives first.

## Quick Revision Summary

- **Producer sets:** Topic, Key, Value, Headers, Timestamp and Partition.
- **Leader assigns:** the Offset, when it appends the record.
- **Tombstone:** a Key with a `null` Value.
- **Six steps:** serialize → choose partition → batch → append on the Leader → copy and commit → poll.
- **Consumers read:** only records below the High Watermark.

**Next:** Chapter 7 looks at topics and partitions, and how many partitions to choose.

---
id: delivery
title: Delivery semantics and transactions
summary: Advanced Technical Study Guide (Kafka 4.x context): how at-most-once, at-least-once, and exactly-once guarantees work across producer, broker, and consumer—and where Kafka's transactional boundary stops.
sources: §1, §2, §5, §11, §14, §15, §20, §21 · Apache Kafka 4.x Delivery Semantics & KIP-890
---

## Roadmap alignment

**Roadmap topics covered in this chapter:**

- **Topic 12 — Delivery Semantics** (Full)
  - *Relevant sections:* 2. Three delivery guarantees; 3. Two halves of delivery semantics; 13. Choosing the right delivery semantic; 11. Exactly-once and external systems
  - *Learning evidence:* For a payment, a click and a stock-level update, choose a delivery semantic, say what configuration delivers it, and defend it.
- **Topic 15 — Transactions & EOS** (Full)
  - *Relevant sections:* 6. Kafka transactions; 8. Exactly-once processing: Kafka-to-Kafka; 9. Isolation levels and Last Stable Offset; 14. Hands-on lab: Test Kafka transactions
  - *Learning evidence:* Describe a transactional consume-process-produce pipeline: which settings, which calls, and what happens on abort.

## 1. Learning objectives

*Advanced Technical Study Guide · Version 2 · Kafka 4.x Context*

By the end of this chapter, you should be able to:

- Explain **at-most-once**, **at-least-once**, and **exactly-once** semantics.
- Understand why delivery guarantees involve **both** producer and consumer.
- Explain producer acknowledgments, retries, and network failure ambiguity.
- Understand Producer ID (PID), sequence numbers, and idempotence.
- Explain Kafka transactions and transactional IDs.
- Understand transaction coordinators, producer epochs, and fencing (including Kafka 4.0 KIP-890).
- Explain consumer offset commit ordering and crash scenarios.
- Understand `read_uncommitted`, `read_committed`, and Last Stable Offset (LSO).
- Implement transactional read-process-write workflows.
- Explain why exactly-once guarantees stop at Kafka's boundary.
- Design reliable Kafka-to-database and Kafka-to-Kafka pipelines.
- Troubleshoot transaction failures and consumer reprocessing.

## 2. The fundamental concept: Three delivery guarantees

Kafka provides three fundamental message delivery semantics:

- **At most once** – Messages may be lost but are never redelivered.
- **At least once** – Messages are never lost but may be redelivered.
- **Exactly once** – Each message is processed once and only once.

### 2.1 At-most-once
The system prioritizes avoiding duplicate processing over avoiding data loss.

- **Example:** A temperature sensor sends 100 readings. The producer does not retry failed sends, or the consumer commits its offset before processing. If a failure occurs, some readings might never be processed.
- **Typical applications:** High-volume telemetry, approximate analytics, non-critical metrics, applications where occasional data loss is acceptable.

### 2.2 At-least-once
The system prioritizes avoiding message loss, accepting that duplicates may occur.

- **Example:** A payment event is consumed and processed, but the consumer crashes before committing its offset. When the consumer restarts, Kafka delivers the same event again.
- **Typical applications:** Payment event ingestion, order processing, inventory updates, financial event pipelines (with duplicate protection).

### 2.3 Exactly-once
The system ensures that processing output and corresponding input progress are committed atomically within a supported transactional boundary.

- **Example:** An order event is consumed, transformed, and published to another Kafka topic. The output record and consumed offset are committed in the same Kafka transaction. Either both become committed or neither does.
- **Typical applications:** Kafka-to-Kafka transformations, financial event aggregation, streaming analytics, stateful Kafka Streams applications.

**Important distinction:** Exactly-once is **not** a universal property of a message traveling through every external system.

| Guarantee | Definition |
|---|---|
| At most once | Messages may be lost but are never redelivered. |
| At least once | Messages are never lost but may be redelivered. |
| Exactly once | Each message is processed once and only once. |

## 3. Two halves of delivery semantics

This is the most important mental model in this chapter. Delivery semantics consist of **two separate problems**:

- **Producer — Publishing durability:** Did the message successfully enter the Kafka log? (`acks` · `retries` · idempotence · transactions · ISR)
- **Consumer — Processing guarantee:** Was the message's business effect applied and its offset recorded correctly? (`poll` · process · commit · idempotency · transactions)

### End-to-end delivery semantics
End-to-end behavior is the combined result of both sides:
- A producer can successfully publish a message while the consumer loses it through incorrect offset management.
- Likewise, a consumer can process a message correctly even though the producer has published it more than once.

**Remember:** Publishing a message once is not the same as processing its business effect once.

## 4. Producer-side semantics: How Kafka handles publishing

### 4.1 The network failure ambiguity
Consider this sequence:
1. Producer sends an order event.
2. Kafka leader receives the event and writes it to its log.
3. Required replicas acknowledge the write.
4. Kafka sends an acknowledgment to the producer.
5. The network connection fails **before** the producer receives the acknowledgment.

Did Kafka commit the message, or did the message fail before commitment? The producer cannot determine this from the network error alone. This is **network failure ambiguity** (like inserting a row into a database with an auto-generated key and losing the response).

### 4.2 What happens when the producer retries?
Before Kafka 0.11.0.0, the producer did not have the modern idempotent producer mechanism, so retrying an uncertain request could create duplicates (giving at-least-once publishing behavior).

| Original request | Retry | Result |
|---|---|---|
| Failed before writing | Successful | One record |
| Successfully written, acknowledgment lost | Successful | Potential duplicate (without idempotence) |
| Successfully written, no retry | No retry | One record, but producer remains uncertain |

## 4.3 Producer acknowledgments (acks)

The `acks` configuration determines how much acknowledgment the producer waits for.

**Important:** `acks=all` means acknowledgment from the current **In-Sync Replicas (ISR)**, not necessarily every configured replica. The broker's `min.insync.replicas` setting controls the minimum ISR size required for a successful write with `acks=all`.

For example, with `replication.factor=3`, `min.insync.replicas=2`, and `acks=all`, the write requires at least two in-sync replicas to acknowledge it. If ISR falls below two, the write fails rather than silently weakening durability.

| Setting | Behavior | Trade-off |
|---|---|---|
| acks=0 | Does not wait for broker acknowledgment | Lowest latency; cannot confirm successful persistence |
| acks=1 | Waits for leader acknowledgment | Leader failure before replication can lose data |
| acks=all (or -1) | Waits for all current ISR replicas | Stronger durability, potentially higher latency |

## 4.4 What does committed mean?

Kafka considers a record **committed** when all replicas currently in the ISR for that partition have applied it to their logs.

Once committed, the record is protected against loss as long as at least one broker holding that partition replica remains alive. All replicas maintain the same logical log offsets.

A committed record is therefore different from merely a record sent by a producer or received by a leader.

## 5. Idempotent producer

*Enabled by default in modern Kafka producer clients unless conflicting settings disable it.*

Idempotence solves the **retry-duplicate** problem. The broker assigns the producer a unique **Producer ID (PID)**, and the producer sends a **sequence number** with each message batch so the broker can identify duplicate batches.

### How it works
1. Producer obtains a PID.
2. Producer sends a message batch with a sequence number.
3. Broker records the batch and sequence information.
4. The acknowledgment is lost.
5. Producer retries the same batch.
6. Broker recognizes the duplicate sequence and avoids appending it again.

### Important configurations
```properties
enable.idempotence=true
acks=all
retries=2147483647
max.in.flight.requests.per.connection=5
```

Compatible constraints: `acks=all`, `retries > 0`, and `max.in.flight.requests.per.connection <= 5`.

### What idempotence does NOT guarantee
- It does **not** prevent two independent application requests from producing the same logical business event.
- It does **not** deduplicate messages from different producers.
- It does **not** make database writes exactly-once.
- It does **not** replace application-level idempotency keys.
- Its ordinary deduplication scope is the producer session, not arbitrary application restarts. For continuity across producer sessions, use transactions with a stable `transactional.id`.

## 6. Kafka transactions

Transactions extend idempotent publishing to **atomic writes across multiple Kafka partitions and consumer offsets**. Without transactions, a producer might write to one partition and fail before writing to another. With transactions, all participating writes commit atomically or abort.

### 6.1 Transactional producer lifecycle
1. Configure a stable `transactional.id`.
2. Call `initTransactions()`.
3. Call `beginTransaction()`.
4. Send records to one or multiple topic partitions.
5. Optionally add consumed offsets using `sendOffsetsToTransaction()`.
6. Call `commitTransaction()` or `abortTransaction()`.

### 6.2 Transactional ID
```properties
transactional.id=order-processor-1
```
The `transactional.id` identifies a logical producer across restarts. When a new producer initializes with the same transactional ID, Kafka coordinates the previous producer's state and **fences off** the older producer.

### 6.3 Producer fencing and epochs
Kafka uses **producer epochs** to distinguish valid producer generations:
1. Producer A starts with a transactional ID and becomes unresponsive.
2. Producer B starts with the same transactional ID.
3. Kafka advances the producer epoch.
4. Producer A attempts to write again — the broker rejects it because its epoch is stale (**producer fencing**).

Kafka 4.0 introduced stronger server-side transaction defenses through **KIP-890**, advancing the producer epoch on each transaction to protect against late or duplicate transactional writes.

### 6.4 Transaction markers
Kafka writes commit or abort markers to participating partitions so `read_committed` consumers can distinguish committed transactional records from aborted ones.

## 7. Consumer-side semantics: Offset management

The order in which a consumer processes a message and commits its offset determines the consumer's delivery semantics.

### 7.1 At-most-once consumer
`Read message → Commit offset → Process message`

If the consumer crashes after committing but before processing, the next consumer begins from the committed offset and skips the unprocessed record (**message loss**).

### 7.2 At-least-once consumer
`Read message → Process message → Commit offset`

If the consumer crashes after processing but before committing, the new consumer reads and processes the message again (**duplicate processing**).

### 7.3 Consumer behavior comparison

| Processing order | Failure window | Guarantee |
|---|---|---|
| Commit -> Process | Crash after commit | At-most-once |
| Process -> Commit | Crash after processing | At-least-once |
| Output + Offset in one transaction | Transaction abort or commit | Exactly-once within the transactional boundary |

## 7.4 Why idempotent business processing matters

Setting an absolute stock level is naturally idempotent:

```json
{ "event_id": "EVT-1001", "product_id": "P-101", "stock": 50 }
```

Applying a relative delta is **not** idempotent (reapplying reduces stock by 10 instead of 5):

```json
{ "event_id": "EVT-1002", "product_id": "P-101", "stock_change": -5 }
```

For non-idempotent operations, use event IDs, unique constraints, deduplication tables, conditional updates, or transactional processing.

## 8. Exactly-once processing: Kafka-to-Kafka

Kafka achieves exactly-once processing when the **output records** and the **consumed offsets** are committed in the same transaction (e.g., reading from `orders` in group `order-processors` and writing to `processed-orders`). If the transaction commits, both become committed; if it aborts, neither becomes visible as committed output nor advances the committed input position.

### 8.1 Read-process-write conceptual Java pattern
```java
consumerConfig.put("enable.auto.commit", false);
consumerConfig.put("isolation.level", "read_committed");
producerConfig.put("transactional.id", "order-processor-1");

producer.initTransactions();

while (running) {
    ConsumerRecords<String, Order> records = consumer.poll(Duration.ofMillis(500));
    producer.beginTransaction();
    try {
        for (ConsumerRecord<String, Order> record : records) {
            ProcessedOrder result = process(record.value());
            producer.send(new ProducerRecord<>(
                "processed-orders", record.key(), result
            ));
        }
        Map<TopicPartition, OffsetAndMetadata> offsets = calculateNextOffsets(records);
        producer.sendOffsetsToTransaction(offsets, consumer.groupMetadata());
        producer.commitTransaction();
    } catch (Exception e) {
        producer.abortTransaction();
        throw e;
    }
}
```

*Note: Production code must classify Kafka exceptions correctly, handle rebalances, and seek back to committed offsets after an abort.*

### Key implementation rules
- **8.2 `sendOffsetsToTransaction()`:** Places the consumer's progress inside the same transaction as the output messages so output and offset cannot diverge inside Kafka.
- **8.3 `enable.auto.commit=false`:** Disables background commits that could advance offsets independently of the transaction.
- **8.4 One producer per consumer instance:** Recommended by Kafka docs for straightforward rebalance and transaction coordination.

## 9. Isolation levels and Last Stable Offset (LSO)

The default consumer `isolation.level` is `read_uncommitted`.

### 9.1 Understanding Last Stable Offset (LSO)
The **LSO** is the boundary up to which a `read_committed` consumer can safely read.

Suppose a partition contains:
- Offset `100`: Transaction A — committed
- Offset `101`: Transaction B — **open**
- Offset `102`: Transaction C — committed
- Offset `103`: Non-transactional record

Even though offsets `102` and `103` have been written, a `read_committed` consumer **cannot advance beyond offset `101`**. It waits for Transaction B to commit or abort. This is why transactions must be kept short.

### 9.2 What happens after transaction abort?
The transaction's output records are marked aborted and the consumer's committed offset stays at its previous value. **However, Kafka does not automatically rewind the consumer's in-memory position**—the application must refetch committed offsets or seek to them before reprocessing.

| Isolation level | Behavior |
|---|---|
| read_uncommitted (default) | Reads transactional and non-transactional records, including aborted transactional records |
| read_committed | Reads only committed transactional records, plus non-transactional records |

## 10. Transaction timeout and internal transaction state

If a transaction remains open beyond `transaction.timeout.ms`, the transaction coordinator can abort it.

### Internal topic: `__transaction_state`
Kafka stores transaction metadata in `__transaction_state`. Typical production defaults expect a three-broker cluster:
- `transaction.state.log.replication.factor=3`
- `transaction.state.log.min.isr=2`

For a single-broker local development cluster, set replication factor and min ISR to `1` so transactions can initialize.

| Setting | Meaning | Typical default |
|---|---|---|
| transaction.timeout.ms | Producer's transaction timeout | 60000 (60 seconds) |
| transaction.max.timeout.ms | Broker's maximum permitted transaction timeout | 900000 (15 minutes) |

## 11. Exactly-once and external systems

**Critical architecture limitation:** Kafka transactions do **not** automatically make external side effects exactly-once.

`Read payment event -> Call external payment API (succeeds) -> Kafka transaction aborts -> Consumer re-reads event -> Payment API called again`

Kafka cannot roll back an already completed external API request.

### 11.1 Three practical solutions
**Approach A — Idempotency key:** Send a stable event ID to the external system so repeat calls return the original result instead of executing twice:
```json
{ "idempotency_key": "PAY-10001", "amount": 5000, "currency": "INR" }
```

**Approach B — Database transaction:** Store the business output and the consumed Kafka offset in the same database transaction:
```sql
BEGIN;
INSERT INTO processed_events(event_id, result) VALUES ('EVT-1001', 'SUCCESS');
UPDATE kafka_offsets SET committed_offset = 105 WHERE consumer_group = 'payment-service';
COMMIT;
```
*(Simplified illustration: production code must use unique event constraints and partition-specific offset tracking.)*

**Approach C — Outbox pattern:** Write business changes and an outbox event in the same database transaction, and let a separate publisher send outbox events to Kafka.

### 11.2 Kafka Connect and HDFS
Depending on the connector, Kafka Connect can store offset information alongside external output (e.g., HDFS). The broader principle: **the system storing the output must cooperate in storing or coordinating the corresponding processing progress.**

## 12. Error handling in transactional consumers

Do not blindly retry every exception. An application that retries a fatal fencing or configuration error indefinitely creates a permanent failure loop.

### Recovery after abort
1. Abort the current transaction.
2. Ensure uncommitted output is not treated as committed.
3. Re-fetch committed consumer offsets or recreate the consumer.
4. Restore the consumer's position.
5. Start a new transaction and reprocess the records.

For simpler implementations, closing and recreating the producer and consumer is often easier to reason about than manually managing every recovery edge case.

| Error category | Expected action |
|---|---|
| Retriable error | Kafka client retries internally where supported |
| Abortable exception | Abort transaction and reprocess input |
| Application-recoverable exception | Reinitialize/restart the producer according to recovery procedure |
| Fatal exception | Stop processing and investigate |

## 13. Choosing the right delivery semantic

Match the semantic to the business consequence of loss versus duplication:

| Business scenario | Recommended approach | Reason |
|---|---|---|
| Payment instruction | At-least-once + idempotency key | Never lose a payment request; prevent duplicate execution |
| Page-click analytics | At-least-once or at-most-once | Depends on acceptable loss and duplication |
| Stock absolute value update | At-least-once + idempotent upsert | Reapplying the same value is harmless |
| Stock decrement event | At-least-once + deduplication | Repeated deltas change the result |
| Kafka-to-Kafka enrichment | Exactly-once transaction | Input offset and output can be atomic |
| Kafka-to-database | At-least-once + DB idempotency or coordinated offset transaction | Kafka cannot atomically commit arbitrary database operations |

## 14. Hands-on lab: Test Kafka transactions

Your local single-broker Kafka environment can demonstrate transaction visibility, provided `__transaction_state` is configured with replication factor `1`.

**Step 1: Create the topic**
```powershell
kafka-topics.bat --bootstrap-server localhost:9092 `
  --create --topic tx-ch8 --partitions 3 --replication-factor 1
```

**Step 2: Produce transactional records**
```powershell
kafka-producer-perf-test.bat `
  --bootstrap-server localhost:9092 `
  --topic tx-ch8 --num-records 20000 --record-size 100 --throughput 200 `
  --transactional-id perf-tx --transaction-duration-ms 5000
```

**Step 3: Start two consumers**
```powershell
# Terminal 1 (sees uncommitted records immediately)
kafka-console-consumer.bat --bootstrap-server localhost:9092 --topic tx-ch8 --command-property isolation.level=read_uncommitted

# Terminal 2 (waits for commit; skips aborted transactions)
kafka-console-consumer.bat --bootstrap-server localhost:9092 --topic tx-ch8 --command-property isolation.level=read_committed
```

**Step 4: Inspect transactions**
```powershell
kafka-transactions.bat --bootstrap-server localhost:9092 list
kafka-transactions.bat --bootstrap-server localhost:9092 describe --transactional-id perf-tx
```
*Use `find-hanging` and `abort` only after understanding the transaction state and the consequences of aborting an active transaction.*

## 15. Production configuration checklist

Use these starting points alongside cluster topology, latency, replication health, and monitoring requirements:

| Configuration | Recommended starting point |
|---|---|
| Producer enable.idempotence | true |
| Producer acks | all |
| Producer retries | Greater than zero |
| Producer transactional.id | Stable and unique per logical producer instance |
| Consumer enable.auto.commit | false |
| Consumer isolation.level | read_committed for transactional processing |
| Transaction duration | Keep short |
| Broker min.insync.replicas | At least 2 in a typical RF=3 production setup |
| Transaction-state replication | RF=3 in a typical production setup |

## 16. Common misconceptions

Key guarantees vs. frequent misunderstandings:

| Misconception | Correct understanding |
|---|---|
| acks=all means exactly-once | It improves publishing durability |
| Idempotence prevents all duplicates | It prevents producer retry duplicates within its supported scope |
| Kafka transactions make database calls exactly-once | External systems need their own coordination |
| Auto-commit is safe for every consumer | It can advance offsets independently of processing |
| read_committed reads only transactional records | It also reads non-transactional records |
| Aborted transactions disappear from the log | Records remain physically present on disk, filtered for read_committed |
| Kafka automatically rewinds after abort | The application must restore its consumer position |
| More retries always improve reliability | Can add delay and cause duplicates without idempotence |
| One transaction can stay open indefinitely | Transaction timeouts and LSO stalling apply |

## 17. System design: End-to-end order processing example

Consider a microservices pipeline:
1. **Order Service** publishes `OrderCreated` using an idempotent producer and `acks=all`.
2. **Payment Service** consumes `OrderCreated`, calls the payment provider with `payment_id` as an **idempotency key**, records the payment result in its DB with a unique event ID, and publishes `PaymentCompleted`.
3. **Inventory Service** consumes `PaymentCompleted` and applies a deduplicated stock update.
4. **Order Service** consumes the status event and updates the order lifecycle.

An interview-ready design explicitly defines: business event IDs, producer durability settings, consumer offset management, database transaction boundaries, external API idempotency, duplicate detection, dead-letter/retry policies, rebalance recovery, and lag/abort observability.

**Core principle:** Use Kafka transactions for Kafka-to-Kafka atomicity and application/database idempotency for external effects.

## 18. Interview preparation

- **Q1. What are Kafka's three delivery guarantees?** **At most once** (messages may be lost but are never redelivered), **At least once** (messages are never lost but may be redelivered), and **Exactly once** (each message is processed once and only once).
- **Q2. What is Kafka's default delivery guarantee?** At-least-once in the conventional producer-retry and process-then-commit model (modern producers also enable idempotence by default to reduce retry duplicates).
- **Q3. How does idempotence work?** Kafka assigns a Producer ID (PID) and checks per-batch sequence numbers to deduplicate retries.
- **Q4. Difference between idempotence and transactions?** Idempotence prevents producer retry duplicates on single-partition writes; transactions atomically commit writes across multiple partitions and consumer offsets.
- **Q5. Why do we need `read_committed`?** To prevent consumers from exposing records from aborted or unfinished transactions.
- **Q6. What is the Last Stable Offset (LSO)?** The boundary preventing a `read_committed` consumer from reading past the earliest open transaction in a partition.
- **Q7. Why doesn't Kafka guarantee exactly-once for a database?** Kafka cannot atomically commit an external DB operation and a Kafka offset without DB cooperation or an outbox/idempotency design.
- **Q8. Consumer crashes after processing but before committing offset?** The event is redelivered and processed again.
- **Q9. What is producer fencing?** Rejecting writes from an older producer instance carrying a stale epoch once a newer instance initializes the same `transactional.id`.
- **Q10. Simplest way to implement EOS stream processing?** Kafka Streams with `processing.guarantee=exactly_once_v2`.

## 19. Final mental model

### Five rules to remember
1. Producer acknowledgments determine how much publishing durability you request.
2. Retries without idempotence can introduce duplicate records.
3. Consumer offset commit ordering determines whether messages can be lost or repeated.
4. Transactions atomically coordinate Kafka output and consumed offsets.
5. External systems must cooperate to provide exactly-once business effects.

**Formula:** `Exactly Once (within Kafka) = Atomic Output + Atomic Offset`

## 20. Practical exercises and mastery checkpoints

Complete these 11 checkpoints before moving to the next Kafka chapter:

- Explain why a producer network timeout does not prove a message was not committed.
- Demonstrate duplicate records with retries and idempotence disabled.
- Enable idempotence and demonstrate retry deduplication.
- Compare `acks=0`, `acks=1`, and `acks=all`.
- Demonstrate consumer commit-before-process and process-before-commit failure scenarios.
- Implement a transactional producer with a stable `transactional.id`.
- Read transactional records using both `read_uncommitted` and `read_committed`.
- Demonstrate an open transaction holding back the Last Stable Offset (LSO).
- Implement `sendOffsetsToTransaction()` for Kafka-to-Kafka processing.
- Demonstrate external database idempotency using an event ID.
- Explain producer fencing and recovery after an abort.

## 21. Official reference material

- [Kafka 4.3 — Message Delivery Semantics](https://kafka.apache.org/43/design/design/)
- [Kafka 4.3 — Producer Configuration](https://kafka.apache.org/43/configuration/producer-configs/)
- [Kafka 4.3 — Transaction Protocol and KIP-890](https://kafka.apache.org/43/operations/transaction-protocol/)
- [Kafka 4.3 — Protocol Documentation](https://kafka.apache.org/43/design/protocol/)

**Version milestone note:** Kafka 0.11.0.0 introduced idempotent producers and transactions; Kafka 4.0 strengthened transactional protocol defenses via **KIP-890** (advancing producer epoch per transaction).

## Quick revision summary

- **At most once:** `Read -> Commit -> Process` — Messages may be lost but are never redelivered.
- **At least once:** `Read -> Process -> Commit` — Messages are never lost but may be redelivered.
- **Exactly once (Kafka-to-Kafka):** `Read -> Process -> Write Output + sendOffsetsToTransaction -> commitTransaction` (or `processing.guarantee=exactly_once_v2` in Kafka Streams) — Each message is processed once and only once within the transactional boundary.
- **External systems:** Require idempotency keys, DB upserts/unique constraints, shared DB offset commits, or the transactional outbox pattern.
- **Next hands-on step:** Implement the transactional read-process-write flow in Java with Spring Boot and test consumer crashes, transaction aborts, and offset seek recovery.

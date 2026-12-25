---
id: event-streaming-fundamentals
title: Event Streaming Fundamentals
summary: Understand pub/sub, queues vs logs and event streaming.
sources: §5, §13 · Event Streaming, Queues, Pub/Sub & Log Fundamentals
---

## 1. What is Event Streaming?

An **event** (also called a **record** or **message**) captures a fact that happened in a business or technical system—such as an order placed, a payment cleared, or a sensor reading reported.

For example: **key** `ORDER-101`, **value** `Payment cleared, ₹5,000`, **timestamp** `10:42:07`. An event can also carry optional **headers**, which are extra details about it.

**Event streaming** is the practice of capturing data in real time as continuous streams of events, storing those event streams durably, and letting applications react to them either immediately as they arrive or retrospectively later.

Three core capabilities define event streaming:

1. **Publish & Subscribe:** Systems emit streams of events continuously while independent applications subscribe to read them.
2. **Durable Storage:** Events remain persisted for a defined retention period rather than vanishing immediately upon delivery.
3. **Real-Time & Retrospective Processing:** Applications transform streams live or rewind to reprocess past events whenever new services launch or bugs are fixed.

## 2. Traditional Message Queues (Point-to-Point)

In a **message queue**, producers place tasks or messages into a shared queue and a pool of worker consumers competes to pull and process them.

- **Delivery rule:** Each message goes to **one worker at a time**. If that worker fails before acknowledging it, the queue can give it to another worker.
- **Lifecycle:** Once the worker acknowledges completion, the message is **removed** from the queue.
- **Best suited for:** Distributing independent background jobs (such as sending password-reset emails or resizing uploaded images) across multiple workers.
- **Where it stops:** Because acknowledged messages are deleted, multiple separate teams cannot independently read the same historical stream, and consumers cannot rewind back to yesterday's events.

## 3. Classic Publish-Subscribe (Pub/Sub)

In classic **publish-subscribe (pub/sub)**, publishers emit events to a named channel/topic and every subscribed application receives its own copy.

- **Delivery rule:** Broadcast one event copy to **every** active subscriber.
- **Best suited for:** Decoupling one event emitter from many independent listeners (for instance, `OrderPlaced` triggering Billing, Shipping, and Notification services without the publisher knowing about them).
- **Where it stops:** Classic ephemeral pub/sub models do not retain long-lived ordered history for late-joining consumers, and splitting one subscriber's workload across multiple parallel instances requires extra routing or queue wiring.

## 4. Queues vs Pub/Sub vs Append-Only Distributed Logs

Modern event streaming introduces a different storage foundation: the **append-only distributed log**.

Instead of deleting a record after one worker reads it—or broadcasting ephemeral copies that disappear—an append-only log writes every event sequentially to persistent log files and never modifies existing entries. Each reader simply tracks its own numeric position (**offset**) in the log.

```
Offset:    0                1                  2                3
Log:       [OrderCreated]   [PaymentCleared]   [OrderShipped]   (next event)
           ^                                                    ^
           Group B: replaying from 0                            Group A: caught up
```

### Why logs bridge queues and pub/sub
- **Multiple independent readers (Pub/Sub behavior):** Reader Group A and Reader Group B maintain separate positions, so both read the complete event history independently.
- **Parallel work sharing (Queue behavior):** The log can be split into parts called **partitions**, and the workers in a group share those parts, so each event goes to one worker in that group, not to all of them.
- **Time-travel replay:** Because reads are non-destructive, any group can rewind its position to reprocess events from an earlier point in time (within retention).

| Model | Who Receives Each Event? | Lifecycle After Read | Replay & Multi-Reader Support |
|---|---|---|---|
| Message Queue (Point-to-Point) | One competing worker in a pool | Deleted once acknowledged | No replay after ack; single-purpose consumption |
| Classic Pub/Sub | Every active subscriber receives a copy | Typically transient / not kept long-term per reader | Late subscribers miss past events unless paired with queues/storage |
| Append-Only Event Log | Every independent consumer group gets all events; instances within a group split the work | Retained by configured time/size policy, untouched by reads | Full replay from any retained position; new groups backfill effortlessly |

## 5. Real-World Mental Shift & Example

**Traditional queue mindset:** *"Send a command message to Consumer B so B executes it and deletes it."*

**Event streaming mindset:** *"Record immutable facts (`OrderPlaced`, `PaymentFailed`) into a durable log so any current or future service can react, aggregate, audit, or replay at its own speed."*

### E-commerce Example
Suppose an Order Service emits an event whenever an order changes state:
- **Billing** reads the stream across 3 worker instances in parallel to charge cards.
- **Notifications** reads the exact same events independently to send confirmation emails.
- **Audit / Search** launches two weeks later, starts reading from the start of retained history, and builds an index without the Order Service re-sending anything. This works only if retention is longer than two weeks.

## 6. Common Misconceptions

| Myth | Reality |
|---|---|
| "Queues and pub/sub cannot coexist in one platform." | **False.** An append-only partitioned log gives pub/sub fan-out across distinct consumer groups while distributing partitions like a queue inside each group. |
| "Reading an event from a log removes it for other consumers." | **False.** Consumers track read positions independently; storage retention controls deletion, not consumer reads. |
| "Event streaming replaces all traditional queues." | **False.** Point-to-point queues still shine when you only need simple worker dispatch, per-message priority/delay routing, and no replay. |

## 7. Concept Check & Review Questions

**Q1: Explain publish-subscribe (pub/sub) vs a message queue.**
A **message queue** uses competing workers so each message is delivered to and processed by **one** worker, then deleted upon acknowledgement. **Publish-subscribe (pub/sub)** broadcasts each published event so **multiple independent subscribers** each receive their own copy and react separately.

**Q2: How does an append-only log extend both models for event streaming?**
Events are appended sequentially and retained on disk instead of popped on delivery. Independent subscriber groups keep separate read positions (delivering pub/sub fan-out and replay), while workers inside the same group share log partitions (delivering queue-style horizontal scaling).

**Q3: Password-reset emails, or order events read by three teams: which model fits each, and why?**
**Password-reset emails** fit a **message queue**: each email is one independent job for one worker, and nobody needs to replay it. **Order events read by three teams** fit an **append-only log**: each team reads the full stream at its own pace, and a new team can replay whatever is still retained.

## Quick Revision Summary

- **Event streaming:** Capture real-time facts, store them durably, and process them live or retrospectively.
- **Message queue:** Point-to-point competing workers; message deleted after acknowledgement; no replay.
- **Pub/sub:** Independent subscribers each receive events; classic brokers lack durable log replay.
- **Append-only log:** Non-destructive storage with independent consumer positions—combining fan-out, parallel work sharing, and replay.

**Next:** Apache Kafka is a platform built on this append-only log. Chapter 2 shows what it adds.

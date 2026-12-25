---
id: share-the-work
title: Share the Work
summary: Watch one group share three partitions, find the consumer with nothing to do, and give it work.
sources: §2, §7, §12, §13, §21
chapter: first-cluster
minutes: 20
---

## Before You Start

**Goal:** see a group share three partitions, and find the consumer with nothing to do.

**You need:** Chapter 3 §4 (one partition belongs to only one member of a group) and Chapter 5 §5. Do Lab 1 first, so you know which key goes to which partition.

Finish Chapter 5 sections 5 and 6 first, keep the `orders` topic, and have the server running. If you used another topic name, such as `orders-demo`, use it in every command here too.

You will use up to seven terminals: the server, the producer, four consumers, and one for looking at the group.

**Expected results:** these come from Chapter 5's output and Kafka's rule for turning a key into a partition. The lab hasn't been run on a real cluster yet, so if yours shows something else, trust your cluster.

## Step 1: Two consumers
**Predict:** three partitions, two consumers. How many partitions does each one get?

If the producer from Lab 1 is still open, use it. If not, start it again:

```
kafka-console-producer.bat --bootstrap-server localhost:9092 --topic orders --reader-property parse.key=true --reader-property key.separator=:
```

Start two consumers. Open a new terminal for each one and run the **same** command:

```
kafka-console-consumer.bat --bootstrap-server localhost:9092 --topic orders --group order-readers --from-beginning --formatter-property print.key=true --formatter-property print.partition=true --formatter-property print.offset=true
```

They print nothing yet. That's normal: after Lab 1, this group has nothing left to read. Wait a few seconds while the group shares out the partitions, then send one record to each partition:

```
ORDER-105:PAID
ORDER-102:DELIVERED
ORDER-101:REFUNDED
```

## Step 1: What you should see
One window should show records from two partitions, and the other from one. Which window gets which can change between runs.

## Step 2: Four consumers
**Predict:** three partitions, four consumers. What will each one do?

Start two more consumers with the same command, wait a few seconds, and send:

```
ORDER-105:SHIPPED
ORDER-102:CLOSED
ORDER-101:CLOSED
```

In another terminal, look at the partitions:

```
kafka-consumer-groups.bat --bootstrap-server localhost:9092 --describe --group order-readers
```

Then look at the members:

```
kafka-consumer-groups.bat --bootstrap-server localhost:9092 --describe --group order-readers --members
```

## Step 2: What you should see
Three windows print one new record each. One window prints nothing new. It can be any of the four, even one that was busy in Step 1.

- **The first command** shows three rows, one per partition, with three different consumers in `CONSUMER-ID`. The idle one owns no partition, so it isn't listed.
- **The second command** lists all four consumers. In `#PARTITIONS`, three of them have 1 and the idle one has 0.

## Step 3: Give the idle one work
**Predict:** you stop one of the three busy consumers. How many partitions will each of the other three have?

Pick a window that printed a record in Step 2 and stop it with `Ctrl+C`. Don't just close the window. With `Ctrl+C`, the consumer tells the group it is leaving. If it can't do that, for example because it crashed, Kafka waits up to 45 seconds before giving its partition to another consumer.

Wait a few seconds, and send:

```
ORDER-105:DELIVERED
ORDER-102:ARCHIVED
ORDER-101:ARCHIVED
```

Then run the `--members` command again.

## Step 3: What you should see
All three records are still read, one in each window. Each of the three consumers left has one partition, including the one that was idle.

The idle one may not have the partition you expected. Kafka shares out all three partitions again, so the others can change partitions too.

## Step 4: Run the other group
The `audit` group hasn't run since Chapter 5. Since then you have sent 4 records in Lab 1 and 9 in this lab.

**Predict:** you start one consumer in `audit` while the other three are still running. Will it be idle? How many records will it print?

```
kafka-console-consumer.bat --bootstrap-server localhost:9092 --topic orders --group audit --from-beginning --formatter-property print.key=true --formatter-property print.partition=true --formatter-property print.offset=true
```

When it stops printing, stop it with `Ctrl+C`.

## Step 4: What you should see
It isn't idle. It is alone in its own group, so it gets all three partitions. It prints the 13 records it had missed, and `Processed a total of 13 messages` when you stop it. If you sent more records, or ran `audit` in between, your number will be different.

## Explain it
1. Your topic has 3 partitions and lag is growing. You go from 3 consumers to 6. Does it help? If not, what would?
2. What was the idle consumer good for?
3. Your team wants to double the consumers to clear a backlog. What do you ask first?

## Answers

1. No. Three of them sit idle, because there are only three partitions to share out. What helps is making each consumer faster, or adding partitions. Adding partitions has a cost: some keys may move to a different partition, so their new records no longer follow the old ones in order.
2. It was a spare. When another consumer stopped, there was still one consumer for each partition.
3. How many partitions does the topic have? Consumers beyond that number have nothing to read.

## When You Finish
Stop the consumers and the producer first, then the server (Chapter 5 §7).

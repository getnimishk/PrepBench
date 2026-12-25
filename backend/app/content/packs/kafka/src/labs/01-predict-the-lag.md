---
id: predict-the-lag
title: Predict the Lag
summary: Work out how far behind a group is, then check your answer on your own Kafka.
sources: §7, §12, §13, §21
chapter: first-cluster
minutes: 15
---

## Before You Start

**Goal:** work out a group's lag before Kafka tells you.

**You need:** Chapter 5 §5 (same key, same partition) and §6 (offsets and lag).

Finish Chapter 5 sections 5 and 6 first, including the `audit` group. Keep the `orders` topic, and have the server running. If you used another topic name, such as `orders-demo`, use it in every command here too.

**Expected results:** these come from Chapter 5's output and Kafka's rule for turning a key into a partition. The lab hasn't been run on a real cluster yet, so if yours shows something else, trust your cluster.

The group tables are shortened. Yours also have columns such as `GROUP`, `TOPIC` and `CONSUMER-ID`.

## Step 1: Write down where you are
Start the `order-readers` consumer and let it print anything waiting:

```
kafka-console-consumer.bat --bootstrap-server localhost:9092 --topic orders --group order-readers --from-beginning --formatter-property print.key=true --formatter-property print.partition=true --formatter-property print.offset=true
```

Stop it with `Ctrl+C`, then look at the group:

```
kafka-consumer-groups.bat --bootstrap-server localhost:9092 --describe --group order-readers
```

If you did only what Chapter 5 asked, you should see:

```
PARTITION   CURRENT-OFFSET   LOG-END-OFFSET   LAG
0           0                0                0
1           3                3                0
2           4                4                0
```

- **`has no active members` is not an error.** Kafka prints it because you stopped the only consumer in the group.
- **Different numbers are fine.** Use yours as the starting point.

## Step 2: Predict
You are about to send these four records while the consumer is stopped:

```
ORDER-101:RETURNED
ORDER-102:SHIPPED
ORDER-104:CREATED
ORDER-105:CREATED
```

ORDER-104 goes to partition 2 and ORDER-105 goes to partition 0. You already know where ORDER-101 and ORDER-102 go. Fill this in **before** you send anything:

| Partition | CURRENT-OFFSET | LOG-END-OFFSET | LAG |
|---|---|---|---|
| 0 | ? | ? | ? |
| 1 | ? | ? | ? |
| 2 | ? | ? | ? |

## Step 3: Send and check
If the producer from Chapter 5 is still open, use it. If not, start it again:

```
kafka-console-producer.bat --bootstrap-server localhost:9092 --topic orders --reader-property parse.key=true --reader-property key.separator=:
```

Send the four records. Then run the group command from Step 1 again and compare it with your prediction.

## Step 3: What you should see

```
PARTITION   CURRENT-OFFSET   LOG-END-OFFSET   LAG
0           0                1                1
1           3                4                1
2           4                6                2
```

- **LOG-END-OFFSET moved** because new records arrived. If you started from other numbers, it still goes up by 1, 1 and 2.
- **CURRENT-OFFSET didn't move** because nobody in the group was reading.
- **The total lag is 4**, one for each record you sent.

## Step 4: Clear the lag
**Predict:** which partition and offset will each of the four records have?

Start the consumer from Step 1 again. When it has printed the records, stop it and look at the group once more.

## Step 4: What you should see
Only the four new records. The partitions may appear in a different order:

```
Partition:0    Offset:0    ORDER-105    CREATED
Partition:1    Offset:3    ORDER-102    SHIPPED
Partition:2    Offset:4    ORDER-101    RETURNED
Partition:2    Offset:5    ORDER-104    CREATED
```

When you stop the consumer, it also prints `Processed a total of 4 messages`. In the group, every LAG is now 0.

## Step 5: Check the other group
You used the `audit` group in Chapter 5 and haven't run it since.

**Predict:** `order-readers` has caught up. What is the lag of `audit`?

```
kafka-consumer-groups.bat --bootstrap-server localhost:9092 --describe --group audit
```

## Step 5: What you should see
`audit` still has a total lag of 4:

```
PARTITION   CURRENT-OFFSET   LOG-END-OFFSET   LAG
0           0                1                1
1           3                4                1
2           4                6                2
```

Each group keeps its own place. When `order-readers` catches up, nothing changes for `audit`.

## Explain it
1. Why did partition 2 get two records?
2. Which offset will `order-readers` read next in partition 1, now that its lag is 0?
3. A group's lag is 4 now and 400 ten minutes later. What does that tell you?

## Answers

1. ORDER-101 and ORDER-104 both go to partition 2. Different keys can share a partition.
2. Offset 4, the next one after the last record it read.
3. Records are arriving faster than the group reads them, or nobody in the group is reading. A small lag that stays small is normal. A lag that keeps growing needs attention.

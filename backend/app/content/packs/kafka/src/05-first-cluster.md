---
id: first-cluster
title: Local Install & First Cluster
summary: Start a one-node Kafka cluster on Windows, send records with keys, and watch a consumer group carry on from where it stopped.
sources: §2, §9, §12, §21 · Apache Kafka 4.3 Quickstart & Tools
---

## 1. What You Will Build

Chapters 1 to 4 explained the terms. Now you will see them on your own machine:

```
Producer  ──►  Broker 1 (also the controller)  ──►  Consumer Group
               topic: orders                        order-readers
               partitions: 0, 1, 2
```

**The mental model:** one Kafka process plays both roles, broker and controller. This is the **combined mode** from Chapter 4: fine for learning, but not for critical systems.

**The half-truth:** "It works on my laptop, so I understand the cluster." One broker shows you topics, partitions, keys, offsets and groups. It can't show you replication or a new Leader being chosen, because there is no second copy.

## 2. Before You Start

- **Java 17 or newer.** Kafka brokers and tools run on Java. Check it with `java -version`.
- **Three terminals:** one for the server, one for the producer and one for the consumer.
- **The commands on your Path:** add Kafka's `bin\windows` folder to your Path, or run the commands from inside that folder.

The examples use Kafka in `E:\workspace\Kafka_Learning\kafka`. If yours is elsewhere, change the path.

## 3. Start Kafka

### Step 1: Choose where Kafka keeps its data
In `config\server.properties`, set `log.dirs` with **forward slashes**:

```
log.dirs=E:/workspace/Kafka_Learning/Kafka_Logs/kraft-combined-logs
```

A single `\` is a special character in this file, so `E:\workspace\...` would create a folder with a mangled name.

### Step 2: Format the storage (once only)
Create an ID for the cluster:

```
kafka-storage.bat random-uuid
```

Then use that ID to prepare the data folder:

```
kafka-storage.bat format --standalone -t <your-cluster-id> -c E:\workspace\Kafka_Learning\kafka\config\server.properties
```

- **`-t`** is the cluster ID you just created.
- **`--standalone`** makes this server the only controller.

If it says the folder is `already formatted`, you did this before. Skip to Step 3; your existing data is still there.

### Step 3: Start the server
In the first terminal:

```
kafka-server-start.bat E:\workspace\Kafka_Learning\kafka\config\server.properties
```

Wait for `Kafka Server started`, and leave this terminal open.

## 4. Create a Topic

In the second terminal:

```
kafka-topics.bat --bootstrap-server localhost:9092 --create --topic orders --partitions 3 --replication-factor 1
```

The replication factor is 1 because there is only one broker to hold a copy. If `orders` already exists, use another name, such as `orders-demo`, in every command below.

Now look at it:

```
kafka-topics.bat --bootstrap-server localhost:9092 --describe --topic orders
```

You should see one line per partition (shortened here):

```
Partition: 0    Leader: 1    Replicas: 1    Isr: 1
Partition: 1    Leader: 1    Replicas: 1    Isr: 1
Partition: 2    Leader: 1    Replicas: 1    Isr: 1
```

Broker 1 leads all three partitions and holds the only copy of each. In the data folder you will also find `orders-0`, `orders-1` and `orders-2`: each partition really is a folder on disk.

## 5. Send and Read Records

### Send records with keys
In the second terminal, start a producer. The text before `:` becomes the key:

```
kafka-console-producer.bat --bootstrap-server localhost:9092 --topic orders --reader-property parse.key=true --reader-property key.separator=:
```

Type these lines, pressing Enter after each:

```
ORDER-101:CREATED
ORDER-102:CREATED
ORDER-101:PAID
ORDER-103:CREATED
ORDER-101:SHIPPED
```

### Read them with a consumer group
In the third terminal:

```
kafka-console-consumer.bat --bootstrap-server localhost:9092 --topic orders --group order-readers --from-beginning --formatter-property print.key=true --formatter-property print.partition=true --formatter-property print.offset=true
```

**Be patient the first time:** on a new cluster, nothing may appear for a minute or so (57 seconds in one test). Leave it running. Later runs are much quicker. You should then see:

```
Partition:1    Offset:0    ORDER-102    CREATED
Partition:1    Offset:1    ORDER-103    CREATED
Partition:2    Offset:0    ORDER-101    CREATED
Partition:2    Offset:1    ORDER-101    PAID
Partition:2    Offset:2    ORDER-101    SHIPPED
```

The partitions may appear in a different order. What matters is this:
- **Same key, same partition:** every ORDER-101 record is in partition 2, in the order you sent it.
- **Different keys can share a partition:** ORDER-102 and ORDER-103 are both in partition 1.
- **A partition can be empty:** none of these keys landed in partition 0.
- **Offsets belong to a partition:** partitions 1 and 2 both have an offset 0.

## 6. Watch the Group Remember Its Place

1. Stop the consumer with `Ctrl+C`. If Windows asks `Terminate batch job (Y/N)?`, type `Y`.
2. In the producer, send two more records:

```
ORDER-101:DELIVERED
ORDER-102:PAID
```

3. In the third terminal, look at the group:

```
kafka-consumer-groups.bat --bootstrap-server localhost:9092 --describe --group order-readers
```

You should see (shortened here):

```
PARTITION   CURRENT-OFFSET   LOG-END-OFFSET   LAG
0           0                0                0
1           2                3                1
2           3                4                1
```

- **CURRENT-OFFSET:** the next offset the group will read, which is its committed offset.
- **LOG-END-OFFSET:** the offset the next new record will get.
- **LAG:** the difference, which is how many records are waiting.

Kafka also prints `Consumer group 'order-readers' has no active members.` That isn't an error: you stopped the only consumer in the group.

4. Start the same consumer command again. It prints **only the two new records**, although the command still says `--from-beginning`. That option applies only when the group has no committed offset.

**Now try one more thing:** run the consumer with `--group audit`. It prints all seven records, because each group keeps its own place and reading doesn't remove anything.

## 7. Stop Kafka

Stop the producer and consumer first, then press `Ctrl+C` in the server's terminal. Your topic, records and committed offsets stay on disk, so next time you only need Step 3: start the server.

`kafka-server-stop.bat` relies on a Windows tool called `wmic`, which newer Windows 11 versions may not have. If it says `'wmic' is not recognized`, use `Ctrl+C`.

## 8. When Something Goes Wrong

| What you see | Why | What to do |
|---|---|---|
| `already formatted` | The storage was prepared earlier | Skip formatting and start the server |
| `Topic 'orders' already exists` | You created it before | Use it, or choose another name |
| `replication factor of 3 cannot be reached` | There is only one broker | Use `--replication-factor 1` |
| `No key separator found` | A line had no `:` in it, and the producer stopped | Start the producer again and type `key:value` |
| `Group order-readers not found` | The group hasn't connected yet | Run the consumer first |
| A folder with a mangled name | `log.dirs` used single backslashes | Use forward slashes, then format again |

## 9. Common Misconceptions

| Myth | Reality |
|---|---|
| "`--from-beginning` always rereads everything." | **False.** It applies only when the group has no committed offset. |
| "Reading a record removes it." | **False.** Another group can still read every record. |
| "Three partitions means three copies." | **False.** Partitions split the data; the replication factor sets the number of copies. |
| "I should format the storage every time I start Kafka." | **False.** Format once, then just start the server. |

## 10. Check Your Understanding

**Q1: Why did every ORDER-101 record land in the same partition?**
Kafka turns the key into a partition number. The same key gives the same partition, as long as the number of partitions doesn't change.

**Q2: A group shows CURRENT-OFFSET 3 and LOG-END-OFFSET 4 for partition 2. Which record will it read next?**
The one at offset 3. One record is waiting, so the lag is 1.

**Q3: You stop your only broker. Can the producer still write to `orders`?**
No. The replication factor is 1, so no other broker has a copy that could take over as Leader. The records are still on disk and are available again when the broker restarts.

## Quick Revision Summary

- **Start:** create an ID, format once, then start the server.
- **Topic:** 3 partitions and replication factor 1 on a single broker.
- **Keys:** the same key goes to the same partition, which keeps its order.
- **Groups:** a restarted consumer carries on from its committed offset.
- **Lag:** LOG-END-OFFSET minus CURRENT-OFFSET.

**Next:** Chapter 6 looks inside a single record and follows it through the cluster.

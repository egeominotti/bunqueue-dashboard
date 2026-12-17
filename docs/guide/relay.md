---
title: Relay
description: Inspect Bunqueue Relay namespaces, node leases, subscriptions, patterns, and retained messages read-only through the control agent.
---

# Relay

Inspect the Relay topic broker built into Bunqueue: active namespaces, the nodes that hold a lease, what they subscribe to, and which messages are retained. Open it to find a node with an expired lease, a growing backlog, or dropped messages.

**Route:** `/relay` · **Needs:** Control agent · **Keys:** `⌘K` or `Ctrl+K`, then type "relay"

![Relay screen with the namespace list and the nodes of the orders namespace](../screenshots/relay.png)

## What you can do

| Task | How |
| --- | --- |
| Pick a namespace | Click its name in **Namespaces**. The first namespace on the page opens by default. |
| Check node health | Read **Lease** and **Last heartbeat** in the **nodes** view. |
| Find lost messages | Look for a red **Dropped** count in the **nodes** view. |
| List one node's subscriptions | Click the node's **Subscriptions** count. |
| Filter subscriptions | In **subscriptions**, choose **Node ID** or **Exact pattern**, type a value, and click **Apply**. |
| See who uses a pattern | In **patterns**, click the pattern's **Subscriptions** count. |
| Read retained messages | Open **retained**. |
| See a node's live streams | Click **Show** in the **Streams** column. |

## What you see

| Panel | Content |
| --- | --- |
| **Namespaces** | Every active namespace with its node, subscription, distinct pattern, and retained message counts. |
| **nodes** | One row per registered node, oldest registration first. |
| **subscriptions** | Node, endpoint, and pattern of each subscription. |
| **patterns** | Each distinct pattern and how many subscriptions use it. |
| **retained** | Unexpired retained messages, the soonest to expire first. |
| **Streams** | Open subscriber connections of one node: address, time open, and time idle. |

A namespace is active while it has a node or an unexpired retained message.

| Node column | Content |
| --- | --- |
| **Node** | The `name` the client registered, or **Unnamed node**, above the node ID |
| **Process** | The host, PID, and version the client reported, when it reported them |
| **Lease** | Green **Healthy** while the lease runs, red **Expired** after it ends |
| **Last heartbeat** | Time since the last heartbeat. **None yet** means no heartbeat since registration, and **Lease ended** marks an expired node. |
| **Backlog** | Messages waiting in the node's durable inbox |
| **Dropped** | Messages lost because the inbox was full, red above `0` |

| Retained column | Content |
| --- | --- |
| **Topic** | The concrete topic, above the message ID |
| **Published**, **Expires** | Publish time and the end of the retain time |
| **Size** | UTF-8 size of the whole message as Bunqueue stores it |
| **Preview** | The first 1,024 characters of the serialized data |

## API calls

| Action | Request |
| --- | --- |
| List namespaces with counts | `GET /relay?target=&start=&end=`, on the global refresh interval |
| List nodes | `GET /relay/:namespace/nodes?target=&start=&end=` |
| List subscriptions | `GET /relay/:namespace/subscriptions?target=&start=&end=`, plus `nodeId=` or `pattern=` |
| List patterns | `GET /relay/:namespace/patterns?target=&start=&end=` |
| List retained messages | `GET /relay/:namespace/retained?target=&start=&end=` |
| Show streams | `GET /relay/:namespace/connections?target=&nodeId=` |

All six are control-agent routes, reached as `/agent/relay/*` through the all-in-one server. The open view polls on the global refresh interval, and polling stops while the tab is hidden. [API mapping](/api-mapping) lists the Bunqueue command behind each route.

## Limits

- **Read-only.** The screen has no publish, retained-message delete, or node sweep. Those change state that belongs to your Relay clients, so the dashboard does not offer them.
- **Managed server only.** The agent sends Relay commands to the Bunqueue server it manages. With the server stopped, the screen says so and links to [Server](/guide/server).
- **No inspector node.** The agent sends raw TCP commands and never registers a Relay node, so inspecting does not change the namespace you read.
- **Pages of 25 rows.** Each list pages 25 rows at a time. The agent refuses a page of more than 100 rows, so one request stays small.
- **Previews only.** A retained message can be large, so the agent sends only its first 1,024 characters and marks a cut preview.
- **Expired nodes stay listed.** Bunqueue keeps a node after its lease ends until a sweep removes it. It also stops reporting the last heartbeat of that node.
- **Exact pattern filter.** **Exact pattern** matches the stored pattern text, not the topics a pattern covers.
- **Namespaces `.` and `..` do not open.** URL parsing rewrites those path segments before the request leaves the browser.

## Related

- [Server](/guide/server): start the managed server that the Relay screen reads.
- [Workers](/guide/workers): job consumers, which are separate from Relay nodes.
- [Control agent](/agent): the loopback agent that bridges the Relay commands.
- [API mapping](/api-mapping): every Relay route and the command behind it.

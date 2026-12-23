---
target: c3-246
scope: block
base: c3-246#n15881@v1:sha256:8c88c9e42a5b0b3fa2c45f466c152b889852e1e590bf7b9da17531e4e1159a84
---
| Boot replay publishes the whole history to subscribers | Calling the tap from the replay path of EventStore instead of only from applyEvent | The tap test attaches the tap before a second initialize on the same data dir and asserts that only a chat created afterwards is published | bun run test src/server/service-bus/event-store-tap.test.ts |

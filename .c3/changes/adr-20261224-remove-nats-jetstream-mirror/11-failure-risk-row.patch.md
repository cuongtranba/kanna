---
target: c3-246
scope: block
base: c3-246#n16119@v1:sha256:053a62000e6ce0a0430e6ac6e6afecbf162b57223c3855b8e4e3098062676e93
---
| A subscriber failure breaks an EventStore write | Removing the guarded call in the in-memory bus | The bus test throws from a handler and asserts later handlers still run | bun run test src/server/service-bus/in-memory-service-bus.test.ts |

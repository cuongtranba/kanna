---
target: c3-227
scope: insert
base: c3-227#n14412@v1:sha256:d858a46879c0aac5fb1b0b7f405b33bcd683182c8738ae5b5a9c5211724b309c
---
| Codex chat retries within seconds or wakes on a Claude token's reset | A Codex limit routed through rotateOrPropose or through the pool clamp in handleLimitDetection | Error-handler test asserts no token\_rotation and a scheduledAt equal to the provider reset | bun run test src/server/claude-session-error-handler.test.ts src/server/codex-app-server.test.ts |

---
target: c3-211
scope: insert
base: c3-211#n13640@v1:sha256:d3b406d930f789fda5e4ef6289682d9d0a87943cf7ae307677b11b70359d2dd4
---
| Usage-limit reset | OUT | Each session keeps the latest account/rateLimits/updated snapshot, observed before the thread and pending-turn filters because it is account-scoped. A turn ending in usageLimitExceeded yields rate\_limit at the later exhausted window's resetsAt (Unix seconds, times 1000) before its result, asking account/rateLimits/read once with a timeout when no snapshot arrived. sessionBudgetExceeded, depleted credits and a null resetsAt yield none. See adr-20261213-codex-usage-limit-auto-continue | c3-210 | src/server/codex-rate-limits.ts, src/server/codex-app-server.ts |

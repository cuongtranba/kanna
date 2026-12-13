---
target: c3-227
scope: insert
base: c3-227#n14375@v1:sha256:4c693c106d32f6c1dbe0f40a79019245747c245af0876f08f15afa7ad104e337
---
| Input — Codex usage limit | No detector parses Codex errors: app-server settles a usage limit as an error result instead of throwing, so codex-rate-limits.ts turns usageLimitExceeded plus the exhausted window's resetsAt into a rate\_limit harness event. See adr-20261213-codex-usage-limit-auto-continue | c3-211 |

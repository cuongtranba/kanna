---
target: ref-local-first-data
scope: block
base: ref-local-first-data#n16817@v1:sha256:02f721844f5663d08d9d927c014b461aa6f1fe43b33f36be3392e8b9118127fd
---

src/shared/branding.ts builds the data dirs and src/server/event-logs.ts the log paths; cli-runtime.ts defaults to localhost; --host / --remote / --share are explicit opt-ins; --password gates /api/ and /ws when set.

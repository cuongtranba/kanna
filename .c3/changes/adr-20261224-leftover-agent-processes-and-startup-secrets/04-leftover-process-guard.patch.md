---
target: c3-234
scope: insert
base: c3-234#n15290@v1:sha256:19dc5eca7e5e18630d1f5e9b76ffa3d67893335ab52845e58bae23ac55f508ce
---
| startLeftoverProcessGuard() | IN | Returns the onVitals listener the server passes to initObservability. While the leftovers together hold more than KANNA_LEFTOVER_MEMORY_LIMIT_MB (default a quarter of host memory, 0 turns it off) it stops the largest first until the rest fit: SIGTERM, then SIGKILL when the same process is chosen again on the next sample. A process of a live agent is never a leftover, so it is never signalled. See adr-20261224-leftover-agent-processes-and-startup-secrets | c3-202 | src/server/leftover-process-guard.ts, src/server/leftover-process-stopper.adapter.ts |

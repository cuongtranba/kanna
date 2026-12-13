---
target: c3-227
scope: insert
base: c3-227#n14383@v1:sha256:c8a53a4dc0d74a63fdb8c9743284cc3929e6b4e1cb3b54adcb073ed0cf6c7873
---
| Alternate — Codex usage limit | runTurn hands the rate\_limit event to handleLimitDetectionWithoutPool, which schedules or proposes at the provider's own reset and never rotates or clamps to the Claude OAuth pool, whose tokens cannot serve a Codex chat; runTurn records the failure as rate\_limit | c3-210 |

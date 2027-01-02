---
target: c3-244
scope: block
base: c3-244#n16688@v1:sha256:00a1d977027b5cd8fb2b5cbcfaa012ef19ef01bcebd77a64767c8fb953f157f3
---
| ref-event-sourcing | ref | Subscriptions, mutes and announced updates are push.jsonl events replayed at boot; dropUnmutedHistory prunes mutes whose latest state is unmuted | Mandatory | The log is rewritten only on load, when pruning drops records. |

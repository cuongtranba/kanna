---
target: c3-246
scope: block
base: c3-246#n15859@v1:sha256:5aafda98a7c561ac338afa43c49d81d7c905cb8b1ec55c5f3edb85491d85b9ca
---
| ref-event-sourcing | ref | The tap publishes only after the event is on disk and folded, so a subscriber never sees a fact the log does not hold | Mandatory | EventStore replays through foldEvent, which has no tap call, so replay is silent. |

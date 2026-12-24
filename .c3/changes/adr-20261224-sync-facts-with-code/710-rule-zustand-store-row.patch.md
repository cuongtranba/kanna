---
target: rule-zustand-store
scope: block
base: rule-zustand-store#n17156@v1:sha256:5c574d4e9d862d4d464c3a385f3fe1f12163ae17085b6311ab99010b34e6165e
---

| Feature store holds its own copy of a server snapshot (chats: ChatSnapshot[]) | Server snapshots live only in the WS-fed stores (kannaStateStore, chatStateStore), written by their socket subscriptions | Two sources of truth diverge; socket reconnect overwrites the copy mid-edit |

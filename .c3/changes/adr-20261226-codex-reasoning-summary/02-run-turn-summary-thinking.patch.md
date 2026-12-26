---
target: c3-210
scope: block
base: c3-210#n14498@v1:sha256:02734cb8bb3703f06672da567846c106de74f26b49250d635e1066dc20c88853
---
| Input — Codex adapter | Routes Codex turns over JSON-RPC. runTurn publishes their live blocks through createLiveBlockPublisher to the registry's onLiveBlock sink, only while its ActiveTurn owns the chat, clears on a settling entry, on a live event that carries no block, and in its finally, and publishes none for a codex\_summary compaction turn, whose assistant\_thinking entries it also drops. See adr-20261226-codex-live-text, adr-20261226-codex-live-tool-progress and adr-20261226-codex-reasoning-summary | c3-211 |

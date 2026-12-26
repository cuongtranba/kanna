---
target: c3-210
scope: block
base: c3-210#n14482@v1:sha256:8b1ac8668977a427cef96ec35c044e09f6f7bc0772d478bab810e2de2fd8e79c
---
| Input — Codex adapter | Routes Codex turns over JSON-RPC. runTurn publishes their live blocks through createLiveBlockPublisher to the registry's onLiveBlock sink, only while its ActiveTurn owns the chat, clears on a settling entry, on a live event that carries no block, and in its finally, and publishes none for a codex\_summary compaction turn. See adr-20261226-codex-live-text and adr-20261226-codex-live-tool-progress | c3-211 |

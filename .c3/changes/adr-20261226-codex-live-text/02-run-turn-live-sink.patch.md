---
target: c3-210
scope: block
base: c3-210#n14450@v1:sha256:ae5d304e3f52dd72f7079533714a8c6d870567d60cdf46a017d184b11eee407d
---
| Input — Codex adapter | Routes Codex turns over JSON-RPC. runTurn publishes their live blocks through createLiveBlockPublisher to the registry's onLiveBlock sink, only while its ActiveTurn owns the chat, clears on a settling entry and in its finally, and publishes none for a codex\_summary compaction turn. See adr-20261226-codex-live-text | c3-211 |

---
target: c3-211
scope: block
base: c3-211#n14538@v1:sha256:3503755ab0e242da2dbb748e9d2aa7be1600ca1dfa4c02954503295d5c8f3af8
---
| Primary path | startTurn sends turn/start → stream notifications → translate to HarnessEvents. item/agentMessage/delta is folded per item by CodexLiveText (codex-live-block.ts) into a bounded live text block, a fresh one per item, pushed before that item's assistant\_text entry; reasoning summary deltas are not streamed because a reasoning item has no entry to settle on. See adr-20261226-codex-live-text | c3-210 |

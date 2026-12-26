---
target: c3-211
scope: block
base: c3-211#n14570@v1:sha256:852f3b805577e70650dd14f93d4ee2be61dabddc89a5712257c7f9b07f5e42a8
---
| Primary path | startTurn sends turn/start → stream notifications → translate to HarnessEvents. CodexLiveBlocks (codex-live-block.ts) owns the turn's one live block: item/agentMessage/delta is folded per item into a bounded live text block pushed before that item's assistant\_text entry; item/commandExecution/outputDelta keeps a bounded, ANSI-stripped output tail per running command and shows its last non-empty line, and item/mcpToolCall/progress its latest message, as a tool\_use block named for the started item; item/completed clears the block only when the completed item is the tool shown, so a parallel item or the reply text survives. Reasoning summary deltas are not streamed because a reasoning item has no entry to settle on. See adr-20261226-codex-live-text and adr-20261226-codex-live-tool-progress | c3-210 |

---
target: c3-211
scope: block
base: c3-211#n14586@v1:sha256:ff401ed0098e074d0a2db575eac0117ac2ce4ba08846e7d16db685dcb69dc4e2
---
| Primary path | startTurn sends turn/start → stream notifications → translate to HarnessEvents. CodexLiveBlocks (codex-live-block.ts) owns the turn's one live block: item/agentMessage/delta is folded per item into a bounded live text block pushed before that item's assistant\_text entry; item/reasoning/summaryTextDelta is folded per item into a bounded live thinking block, a blank line between summary parts, settled by the assistant\_thinking entry translateItemToToolResults makes from the completed reasoning item's non-empty summary parts; item/commandExecution/outputDelta keeps a bounded, ANSI-stripped output tail per running command and shows its last non-empty line, and item/mcpToolCall/progress its latest message, as a tool\_use block named for the started item; item/completed clears the block only when the completed item is the tool shown, so a parallel item or the reply text survives. Raw reasoning content is not shown. See adr-20261226-codex-live-text, adr-20261226-codex-live-tool-progress and adr-20261226-codex-reasoning-summary | c3-210 |

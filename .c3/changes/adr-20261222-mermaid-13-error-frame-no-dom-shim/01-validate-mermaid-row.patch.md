---
target: c3-226
scope: block
base: c3-226#n14651@v1:sha256:18c362bafafa7282c24aadb97014ec033b3fc29d0311066e249ee9567ee45fea
---
| validate_mermaid tool | OUT | Takes one source (a diagram without its ``` fence) and answers VALID, or isError: true carrying the offending line, mermaid's caret excerpt and an actionable hint (formatMermaidDefect). isError is deliberate — it is what makes the model treat the reply as work to redo rather than a note. Registered by buildValidateMermaidToolList whenever a chatId is present, so subagents get it too; one tool() call registers it on the in-process server. Backed by KannaMcpArgs.parseMermaid, defaulting to mermaid-parse.adapter.ts — the only server module that loads mermaid, whose parser needs no DOM since mermaid 13. Read-only: does not touch the durable approval protocol | c3-114 | src/server/kanna-mcp.ts, src/server/mermaid-parse.adapter.ts, src/shared/mermaid-validate.ts |

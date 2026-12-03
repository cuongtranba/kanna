---
target: c3-242
scope: insert
base: c3-242#n14934@v1:sha256:582027ede3719787265cef12e055f001a61fc32d4dfb9ec809146d661edf5c42
---
| Operations | OUT | send\_message and enqueue\_message return operationId op.chatId.callId built from the server-stamped origin, and the dedupe guard returns the original id on a retry; readOperation derives queued, working, input\_required, completed, failed or cancelled (with reason interrupted, turn\_failed or dequeued) from the chat queue, the transcript entries after that prompt and the runtime status, so no store event names an operation; get\_operation reads it, wait\_for\_operation long-polls on the event feed until it changes, finishes or needs input, and cancel\_operation dequeues a queued operation or cancels the turn only when that operation owns it, never another operation's turn | c3-206 | src/server/remote-mcp/remote-mcp-operations.ts, src/server/remote-mcp/remote-mcp-tools-operations.ts, src/server/remote-mcp/remote-mcp-follow.ts |

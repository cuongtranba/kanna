---
target: ref-event-sourcing
scope: block
base: ref-event-sourcing#n16784@v1:sha256:167e6cb28497074823ccd46e50facdb7629367614891267d31cd0c9e37eaf65a
---

Append-only JSONL event logs under ~/.kanna/data (projects, chats, queued-messages, turns, schedules, tool-requests, chat-tasks and others), one transcript log per chat, plus a compacted snapshot.json. Chat state uses no database. Implemented by src/server/event-store.ts, src/server/events.ts and src/server/event-logs.ts.

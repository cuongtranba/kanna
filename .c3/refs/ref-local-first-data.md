---
id: ref-local-first-data
c3-version: 4
c3-seal: c2825b490399d65e01d6cf815a1b511ea3689169fa6c7e218c2292751b9fbec8
title: Local-First Data
type: ref
goal: All persistent state sits under ~/.kanna (event logs, transcripts and settings in ~/.kanna/data); the server binds to 127.0.0.1 by default and only exposes wider surfaces (LAN, tunnel) when the user opts in.
---

# local-first-data

## Goal

All persistent state sits under ~/.kanna (event logs, transcripts and settings in ~/.kanna/data); the server binds to 127.0.0.1 by default and only exposes wider surfaces (LAN, tunnel) when the user opts in.

## Choice

src/shared/branding.ts builds the data dirs and src/server/event-logs.ts the log paths; cli-runtime.ts defaults to localhost; --host / --remote / --share are explicit opt-ins; --password gates /api/ and /ws when set.

## Why

Zero cloud lock-in, zero hosting cost, user owns data on their disk, safe default for a developer tool.

## How

| Guideline | Example |
| --- | --- |
| All file paths come from branding.ts and storeLayoutFor | projects.jsonl, snapshot.json |
| Bind only what user asked for | default 127.0.0.1, --remote for 0.0.0.0 |
| --password gates the API and the socket | /api/ and /ws answer 401; /health, the app shell and /api/share/ stay open |

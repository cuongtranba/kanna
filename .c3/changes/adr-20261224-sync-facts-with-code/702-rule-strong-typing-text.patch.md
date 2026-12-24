---
target: rule-strong-typing
scope: block
base: rule-strong-typing#n17113@v1:sha256:7e110467821b764c655f13db69c1331592e23c71af38ac5825037c97b15ea180
---

All values crossing a Kanna boundary (client↔server WebSocket envelopes, JSONL events↔read-models, provider adapter↔agent coordinator, shared module exports) must have a named TypeScript type. No `any`, no `unknown` in any position, no untyped object literals at boundaries. This is a project-wide standard for every package in `src/`.

---
target: c3-246
scope: block
base: c3-246#n16100@v1:sha256:a45583f4f122cb9b87faa8a897a5f11adc3c33a08136979cfdda39cd47f950a5
---
| BusEnvelope | OUT | v 1, id, subject kanna.domain.event, ts, source, direction inbound or internal, idempotencyKey, optional chatId and projectId, payload as JsonValue | idempotencyKey is deterministic per event (store:kind:entity:timestamp, transcript:chat:entryId) so a subscriber can dedupe | src/shared/service-bus/envelope.ts |

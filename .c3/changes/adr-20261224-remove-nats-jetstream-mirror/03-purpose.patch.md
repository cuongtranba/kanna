---
target: c3-246
scope: block
base: c3-246#n16090@v1:sha256:070aed0aa3c1fb9643461de7866875cdea0958809d6ece8eb30dd9a2fe9521ae
---
Owns the BusEnvelope contract in src/shared/service-bus, the NATS-style subject matching, the in-memory ServiceBus and its subscribers, the table that decides which StoreEvent kinds become which subject (and which never leave the process), the transcript kind allow-list, and the EventStore tap that turns an applied event or an appended entry into an envelope. Non-goals: it does not store events, does not retry a failed subscriber, and has no broker.

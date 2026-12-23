---
target: c3-246
scope: block
base: c3-246#n15850@v1:sha256:f52038e5fcb876d5da21554ae868959dfca95b08c67e1960f4f35553b98cec04
---
| Runtime | In-process. createInMemoryServiceBus is built once in createApplicationServices, and the EventStore tap is attached in the same step. The store never sends a replayed event to the tap, so boot publishes nothing whatever the attach order. |

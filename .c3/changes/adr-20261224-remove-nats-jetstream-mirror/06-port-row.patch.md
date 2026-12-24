---
target: c3-246
scope: block
base: c3-246#n16101@v1:sha256:99ef444b66a89d0a42062ab12516760aaa3aa6297de64b58f9446f4d2e490827
---
| ServiceBus port | IN/OUT | publish is synchronous and never throws; subscribe takes a NATS-style pattern with star and greater-than wildcards | A failing subscriber is logged and counted, never propagated to the publisher | src/server/service-bus/service-bus.ts |

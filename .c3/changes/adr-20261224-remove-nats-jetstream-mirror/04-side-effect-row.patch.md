---
target: c3-246
scope: block
base: c3-246#n16096@v1:sha256:ddfecce440799ebbec6f823c2df06c100ac9b19ea33417727e54515a0bcaf322
---
| ref-side-effect-adapter | ref | The bus performs no IO; a subscriber that needs IO owns its own adapter | Mandatory | in-memory-service-bus.ts and event-store-tap.ts import no node or Bun IO. |

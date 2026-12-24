---
target: c3-214
scope: block
base: c3-214#n14213@v1:sha256:56ce6f60ead5d298703c90cf9c866ca8e4da2fbe277db861a887807f97634d06
---
| Discovery projection | OUT | DiscoveredProject[] with localPath, title, modifiedAt, discoveredByProviders (AgentProvider[] of all adapters that found the path). A session file or project directory that vanishes during the scan is skipped, because Codex compresses its session files while Kanna reads them | c3-207 | src/server/discovery.adapter.ts |

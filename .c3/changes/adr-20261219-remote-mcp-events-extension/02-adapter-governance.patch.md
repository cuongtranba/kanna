---
target: c3-242
scope: block
base: c3-242#n15497@v1:sha256:e313a0369d10262d6e96b2d22f14968500418c01c41183995941086bcb444c58
---
| ref-side-effect-adapter | ref | Only adapters touch the filesystem, the network and Better Auth | must follow | better-auth-oauth.adapter.ts and server-io.adapter.ts hold the IO; webhook-egress.adapter.ts owns DNS resolution and the outbound webhook fetch the SDK's WebhookSender delegates to, and remote-mcp-event-subscriptions.adapter.ts the 0600 webhook subscription store |

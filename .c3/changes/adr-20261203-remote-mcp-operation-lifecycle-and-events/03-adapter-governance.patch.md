---
target: c3-242
scope: block
base: c3-242#n14919@v1:sha256:23cec9fad84b96dc26e42395d92b1f2d0f05224ebd80a4c41cf403f97d49751e
---
| ref-side-effect-adapter | ref | Only adapters touch the filesystem, the network and Better Auth | must follow | better-auth-oauth.adapter.ts and server-io.adapter.ts hold the IO; webhook-egress.adapter.ts owns DNS resolution and the outbound webhook fetch and remote-mcp-event-subscriptions.adapter.ts the 0600 subscription file |

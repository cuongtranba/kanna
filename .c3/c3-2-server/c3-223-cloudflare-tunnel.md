---
id: c3-223
c3-seal: f7562f43bd64205de251c9a7b36d02a97d69839dba11f5ed8c5c33c9984f1916
title: cloudflare-tunnel
type: component
category: feature
parent: c3-2
goal: 'Let the agent proactively propose Cloudflare quick tunnels for local ports via the Kanna `expose_port` MCP tool. Each call is gated by the Cloudflare Tunnel setting: `enabled` toggles the tool on/off, and `mode` (`always-ask` | `auto-expose`) decides whether the user confirms each proposal or it spawns automatically.'
uses:
    - ref-cqrs-read-models
    - ref-strong-typing
    - ref-ws-subscription
    - rule-strong-typing
---

# cloudflare-tunnel

## Goal

Let the agent proactively propose Cloudflare quick tunnels for local ports via the Kanna `expose_port` MCP tool. Each call is gated by the Cloudflare Tunnel setting: `enabled` toggles the tool on/off, and `mode` (`always-ask` | `auto-expose`) decides whether the user confirms each proposal or it spawns automatically.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Expose agent-started local services through opt-in cloudflared quick tunnels via an agent-callable tool" |
| Category | feature |
| Lifecycle | Per-chat records; a tunnel ends on a user stop, when cloudflared exits, or at server shutdown |
| Replaceability | Replaceable provided event union + WS command surface preserved |

## Purpose

Exposes a Kanna MCP tool (`mcp__kanna__expose_port`) that the agent calls proactively after starting a local server. Each call records a `tunnel_proposed` event the UI renders as an accept/dismiss card. Acceptance spawns `cloudflared --url` and projects state over WS. Non-goals: named tunnels, port allowlists, auto-installing cloudflared, bash-output port detection.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | cloudflareTunnel.enabled set true in settings | c3-202 |
| Input — agent MCP tool | expose_port calls into TunnelGateway | c3-226 |
| Input — child process | tunnel-manager.adapter.ts spawns cloudflared | c3-223 |
| Input — settings store | Reads enabled + mode + cloudflaredPath | c3-202 |
| Internal state | Tunnel records derived from the durable tunnel events, plus the running child processes in memory | c3-223 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Users expose agent-started services without leaving Kanna | c3-2 |
| Primary path | Agent calls expose_port → propose → user accepts → spawn tunnel | c3-208 |
| Alternate — auto-expose | mode=auto-expose: propose + accept (source: "auto_setting") + spawn in one step; tool returns auto_exposed | c3-202 |
| Alternate — already live | Duplicate proposal for same port returns already_live | c3-223 |
| Alternate — disabled | Settings disabled returns disabled, no event | c3-202 |
| Alternate — stop | User stop, cloudflared exit, server shutdown; tunnels left live by a previous run are marked stopped at boot | c3-223 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-cqrs-read-models | ref | Tunnel state projected over WS | must follow | Push, never pull |
| ref-ws-subscription | ref | Reuses single-WS broadcast pipeline | must follow | No new push channel |
| ref-strong-typing | ref | Typed event union + injected interfaces | must follow | No any in gateway or spawner |
| rule-strong-typing | rule | Compliance target added by c3x wire; refine what must be reviewed or complied with before handoff. | wired compliance target beats uncited local prose | Added by c3x wire for explicit compliance review. |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| Tunnel projection | OUT | Adds tunnels + liveTunnelId to chat snapshot | c3-207 | src/server/cloudflare-tunnel/read-model.ts |
| tunnel.accept/tunnel.stop/tunnel.retry | IN | Typed WS commands | c3-208 | src/server/cloudflare-tunnel/gateway.ts |
| expose_port MCP tool | IN | Agent-callable tool that calls TunnelGateway.proposeFromTool | c3-226 | src/server/kanna-mcp.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Always-on regression | Default flips to enabled | Tunnels spawn without user consent | bun run test src/server/app-settings.test.ts |
| Tunnel leak after chat close | No production code calls TunnelGateway.closeChat | cloudflared runs until a user stop or server shutdown | grep closeChat in src/server for a caller outside src/server/cloudflare-tunnel/gateway.ts |
| Silent auto-accept regression | accept triggered without user action | tunnel_accepted with source auto_setting while mode is always-ask | grep source: "user" in src/server/cloudflare-tunnel/gateway.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/cloudflare-tunnel/events.ts | c3-223 Contract | Event payload detail | src/server/cloudflare-tunnel/events.ts |
| src/server/cloudflare-tunnel/read-model.ts | c3-223 Contract | Projection detail | src/server/cloudflare-tunnel/read-model.ts |
| src/server/cloudflare-tunnel/tunnel-manager.adapter.ts | c3-223 Contract | Spawner detail | src/server/cloudflare-tunnel/tunnel-manager.adapter.ts |
| src/server/cloudflare-tunnel/gateway.ts | c3-223 Contract | WS command + propose API | src/server/cloudflare-tunnel/gateway.ts |
| src/server/kanna-mcp.ts | c3-223 Contract | expose_port MCP tool wiring | src/server/kanna-mcp.ts |
| src/server/cloudflare-tunnel/e2e.test.ts | c3-223 Contract | Integration test | src/server/cloudflare-tunnel/e2e.test.ts |

---
id: c3-218
c3-version: 4
c3-seal: bd79433e9722a6ecf7c021a5a5994bfcdf21fd97149f13d5097d95db7be8f05f
title: share
type: component
category: feature
parent: c3-2
goal: Create public trycloudflare URLs or named Cloudflare tunnels and emit terminal QR output.
uses:
    - ref-local-first-data
---

# share

## Goal

Create public trycloudflare URLs or named Cloudflare tunnels and emit terminal QR output.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Provide opt-in --share remote access via Cloudflare tunnels" |
| Category | feature |
| Lifecycle | Spawned only when --share or --cloudflared is set; cleaned on shutdown |
| Replaceability | Replaceable provided tunnel URL + QR output contract preserved |

## Purpose

Spawns `cloudflared` to obtain a public URL, prints the QR code in the terminal, and exposes the URL to the CLI banner. Non-goals: in-chat tunnel detection (lives in c3-223), per-port tunnels.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | --share or --cloudflared set; ensureCloudflaredInstalled installs the binary to bin/cloudflared under the Kanna root when it is missing, unless CLOUDFLARED\_BIN names one | c3-201 |
| Input — cloudflared package | Tunnel.quick and Tunnel.withToken spawn cloudflared and emit url, connected, error and exit | c3-218 |
| Input — share types | ShareMode (off, quick or token) and isTokenShareMode | c3-306 |
| Internal state | One tunnel handle per server | c3-218 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Remote users open the local Kanna over a tunnel | c3-2 |
| Primary path | Spawn cloudflared → parse URL → print QR | c3-201 |
| Alternate — named tunnel | --cloudflared passes a tunnel token to Tunnel.withToken; with no public hostname the CLI warns and prints only the local URL | c3-201 |
| Alternate — stop | runCli's stop calls the tunnel's stop() before it stops the server | c3-201 |
| Failure — tunnel start error | The server is stopped and the CLI exits with code 1; a missing binary is installed first | c3-201 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-local-first-data | ref | Only runs on explicit opt-in | must follow | No tunnel without --share or --cloudflared |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| startShareTunnel(localUrl, shareMode, deps) | OUT | Resolves to publicUrl (null for a named tunnel with no hostname) and stop(); logShareDetails prints the QR code and URLs. A named tunnel hands its token to cloudflared through TUNNEL_TOKEN, set only around the spawn, so the token is never an argument that ps can show | c3-201 | src/server/share.ts, src/server/share-defaults.adapter.ts |
| stop() on the started tunnel | IN | Stops cloudflared on shutdown | c3-201 | src/server/share.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Tunnel leak on shutdown | Stop hook skipped | cloudflared lingers after exit | bun run check against src/server/share.ts |
| Public URL missing | The cloudflared package stops emitting url | startShareTunnel never resolves for a quick tunnel | bun run test src/server/share.test.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/share.ts | c3-218 Contract | Tunnel impl detail | src/server/share.ts |

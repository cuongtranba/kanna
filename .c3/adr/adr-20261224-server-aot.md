---
id: adr-20261224-server-aot
c3-seal: c652a9df595cf0e8b6df7bd76463322aeac39d9aafd4bf6b338ae42f12abdf34
title: server-aot
type: adr
goal: Ship the Kanna server, on npm and in every deploy from a checkout, as a native executable that Bun 1.5 compiles ahead of time, and remove the path that ran it from TypeScript source under the JIT. This replaces the statement in adr-20261222-beacon-aot that the server stays source run by Bun.
status: accepted
date: "2026-12-24"
---

## Goal

Ship the Kanna server, on npm and in every deploy from a checkout, as a native executable that Bun 1.5 compiles ahead of time, and remove the path that ran it from TypeScript source under the JIT. This replaces the statement in adr-20261222-beacon-aot that the server stays source run by Bun.

## Context

`@cuongtran001/kanna` published `src/server` and a `bin/kanna` with a `#!/usr/bin/env bun` line, so each install needed Bun on PATH and each start transpiled and JIT-compiled the server. adr-20261222-beacon-aot left the server that way for two reasons: plugins start `process.execPath` with a TypeScript file, which needs a real Bun, and an executable had no channel to ship through. The owner then asked for the deployment and the installer to use the ahead-of-time build with no JIT path left. Constraints: Bun cannot compile ahead of time for another platform; installed Kannas update themselves with `bun install -g @cuongtran001/kanna@VERSION`, so that exact command has to deliver the executable; npm trusted publishing is set up for one package name; and the Claude Agent SDK's native `claude` is a separate per-platform package that Kanna should not redistribute.

## Decision

npm stays the only channel. `@cuongtran001/kanna@X` becomes a shell launcher whose optional dependencies are npm aliases to platform versions of the same package, `@cuongtran001/kanna@X-darwin-arm64` and so on, each limited by `os`, `cpu` and `libc`. Codex ships the same way. It needs no new package names or publisher setup, and installs made from source move over with their normal update command. Each platform version depends on that platform's Agent SDK package, and the server finds `claude` by walking up `node_modules` from its own executable.

The executable has several roles and one owner for them, `executable.adapter.ts`. Its entry, `main.adapter.ts`, is the supervisor by default, the server child, the plugin compiler or a plugin host. Plugins therefore start the same program again instead of a Bun with a script. `aotAllowCodeFromDisk` lets it load a compiled plugin from disk. The JIT and the `bun` command line are trimmed out, so a plugin that has its own `package.json` needs Bun on PATH to install its packages. Nothing else does.

`scripts/aot-build.ts` is the one compile step for the server and the beacon. It fails when the output embeds a JavaScript bundle instead of native code. `server-build.yml` builds, packs, installs and drives the server on four native runners, for pull requests and for releases. A release publishes nothing unless all four pass, and publishes the launcher last.

```mermaid
flowchart LR
  src["src/server/main.adapter.ts + dist/client"] --> build["build-server.ts on 4 native runners"]
  build --> marker{"Is it native code?"}
  marker -->|"no"| fail["Exit 1, keep the old file"]
  marker -->|"yes"| pack["npm-packages.ts: platform tarball + launcher"]
  pack --> verify["verify:server installs and drives it"]
  verify -->|"any platform fails"| none["Nothing is published"]
  verify -->|"all 4 pass"| publish["publish-npm.ts: platforms, then launcher as latest"]
  publish -->|"install or self-update"| run["Machine runs the executable"]
```

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - named only to complete the top-down descent | c3-0#n1@v1:sha256:9c303557d96452b7772f69b54d6fc708df5abb45af1aa7807eda1e388cbd96c2 | none |
| c3-2 | container | N.A - named only to complete the top-down descent | c3-2#n13620@v1:sha256:cdbf6975e8a35b0d03558be6822dfae166482c24fb86b0433f60e8167f5c91e4 | none |
| c3-201 | component | The process entry is a native executable, and Bun is no longer a precondition | c3-201#n13699@v1:sha256:e398d6b111b7d2df3d57b9c372bf29ce72581ef0f01f92a1a2870bde66925cd3 | Precondition and initialization rows updated, rows added for the executable and this decision |
| c3-218 | component | The tunnel binary cannot live beside a package path that was fixed on the build machine | c3-218#n14600@v1:sha256:77d0b8bbce5165858207722da0deb775b24f560401d7f86268ee318428bd1dcb | Precondition row names the new location |
| c3-238 | component | Plugin children are roles of the same executable | c3-238#n15730@v1:sha256:9b98eba2a81f883b175bebb556f90509a7b7338f45c105bf6355cfce41be19be | Row added for how the children start |

## Work Breakdown

| Area | Detail | Evidence |
| --- | --- | --- |
| Entry and roles | One program, dispatched by role; children start through roleCommand | src/server/main.adapter.ts and src/server/executable.adapter.ts |
| Compile | Shared ahead-of-time compile with the native-code check | scripts/aot-build.ts, scripts/build-server.ts and scripts/build-beacon.ts |
| Packages | Launcher and platform manifests, publish order, skip of versions already on npm | scripts/npm-packages.ts and scripts/publish-npm.ts |
| Gate | Real installs from a local registry, then the installed program is driven | scripts/verify-server-executable.ts |
| CI and release | One reusable workflow for both | .github/workflows/server-build.yml |

## Enforcement Surfaces

| Surface | Behavior | Evidence |
| --- | --- | --- |
| aot-build.ts | Fails when the executable is not native code | bun run build:server |
| verify:server | Installs with Bun and npm, serves the embedded client, stops cleanly, and compiles, runs and calls a plugin with no Bun on PATH | bun run verify:server |
| release-please-workflow.test.ts | Pins that publish waits for every platform | bun run test scripts/release-please-workflow.test.ts |
| package.json private | A plain npm publish of the source tree is refused | package.json |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Separate npm packages per platform | Each name needs its own first publish and trusted-publisher setup, and gives users nothing over the aliases |
| Download the executable from GitHub in a postinstall script | Bun blocks dependency postinstall scripts by default, so the installed Kannas' own update command would leave them without a program |
| Keep the source in the package as a fallback | It is the JIT path the owner asked to remove, and it would hide a platform that has no working executable |
| Keep the JIT and the bun command line in the executable so plugins can install packages without Bun | It adds 63 MB to every install for the few plugins that have npm dependencies |
| Cross-compile everything on one Linux runner | Bun cannot compile ahead of time for another platform |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| The experimental compiler miscompiles a path the gate does not drive | The gate runs on every shipped platform, and Rollback in Settings returns to the previous version | verify:server on four runners |
| An install that omits optional dependencies has no program | The launcher says which package is missing and how to install it | bin/kanna |
| A machine on musl or Windows has no executable | Documented as unsupported; the launcher names the platform it looked for | wiki getting-started/install |
| A failure between two publishes leaves a partial release | The launcher is published last, so latest never names a missing executable, and a second run skips what npm already has | scripts/publish-npm.ts |
| A wrapper that starts src/server/cli.ts itself stops working | Documented; bin/kanna works for both kinds of release | wiki guides/ops/self-update |

## Verification

| Check | Result |
| --- | --- |
| bun run test, bun run check, bun run check:arch | pass |
| bun run verify:server on macOS arm64 and x64, Linux x64 and arm64 | pass |
| A published source release updates itself to the packed executable and serves | pass, on macOS arm64 |

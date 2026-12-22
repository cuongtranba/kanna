---
id: adr-20261222-beacon-aot
c3-seal: 78bb6f794aa6a019e6a59aa973515f675cf6eeebd956aa4878b08ad130dc05fe
title: beacon-aot
type: adr
goal: Ship the command-line beacon as a real ahead-of-time native executable built by Bun 1.5, prove each shipped executable before it is uploaded, and keep a separately named JIT build of the same version as an explicit rollback. The Kanna server stays source run by Bun.
status: accepted
date: "2026-12-22"
---

## Goal

Ship the command-line beacon as a real ahead-of-time native executable built by Bun 1.5, prove each shipped executable before it is uploaded, and keep a separately named JIT build of the same version as an explicit rollback. The Kanna server stays source run by Bun.

## Context

The beacon is the only executable Kanna compiles with Bun: five binaries were cross-compiled on one Linux runner by `bun build --compile`, with the bundle interpreted and JIT-compiled at run time. Bun 1.5 adds `--aot`, which is experimental and cannot target another platform. Two properties of older Bun versions matter. Bun 1.3.11 and 1.4.2 accept `--aot`, ignore it and exit 0, so a build can claim to be ahead of time and be JIT. And Bun 1.3.11, which built every release so far, declares the whole file's length for a sliced file body, so a released beacon cannot send a file above 8 MiB, and the same beacon source built with it lost an operation in 16 of 389 test lifecycles on Linux arm64 and failed an upload in 6 of 200 on macOS arm64, where both 1.5.0 builds failed none. A beacon updates itself to the canonical asset of the server's version (adr-20261010-beacon-self-update), so whatever that asset is reaches every paired machine that has automatic updates on.

## Decision

The canonical `kanna-beacon-OS-ARCH` asset is the ahead-of-time build, and each release also carries `kanna-beacon-OS-ARCH-jit`. `packageManager` pins Bun 1.5.0 for every build. `scripts/build-beacon.ts` inspects the executable it produced and deletes it, exiting 1, when it is not the kind that was asked for; there is no fallback from one kind to the other. `beacon-build.yml` builds both kinds on five native runners and runs `verify:beacon` on them; pull requests and releases call the same workflow, and a release uploads nothing unless all five pass. The updater is unchanged, because it is a security boundary: it knows one asset name and never learns about the JIT build. The server is not migrated: it is published as npm source, plugins start `process.execPath` with a TypeScript file and so need a real Bun, and a server executable would be a new distribution channel.

```mermaid
flowchart LR
  src["src/beacon/entry.adapter.ts"] --> build["scripts/build-beacon.ts on 5 native runners"]
  pin["packageManager: bun 1.5.0"] --> build
  build -->|"--aot"| aot["kanna-beacon-OS-ARCH"]
  build -->|"--jit"| jit["kanna-beacon-OS-ARCH-jit"]
  aot --> marker{"Is it the requested build?"}
  jit --> marker
  marker -->|"no"| fail["Delete file, exit 1"]
  marker -->|"yes"| verify["verify:beacon drives both executables"]
  verify -->|"any platform fails"| none["Release gets no beacon binaries"]
  verify -->|"all 5 pass"| release["GitHub release + SHA256SUMS"]
  release -->|"self-update, installer"| run["Machine runs AOT beacon"]
  release -.->|"KANNA_BEACON_BUILD=jit"| back["Machine runs JIT beacon"]
```

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - named only to complete the top-down descent | c3-0#n3@v1:sha256:c9f10a833b3e499d1329f9637c65ac8e7c7b9f78b6210e91ff3f44b8d31e38bc | none |
| c3-2 | container | N.A - named only to complete the top-down descent | c3-2#n13311@v1:sha256:87984e312939cc03eed326c220cafc5c1bc82c40e789678100477a162a4901ce | none |
| c3-241 | component | The command-line beacon's executable is ahead of time by default, with a JIT build beside it | c3-241#n15540@v1:sha256:039dc715a060d3708f5c838b65880fa30d470fc1dc83e0cb41fee9bf24ece1c8 | Runtime row updated, and rows added for the executable build and this decision |

## Work Breakdown

| Area | Detail | Evidence |
| --- | --- | --- |
| Build | Two build kinds, per-kind asset names and the kind check | scripts/build-beacon.ts |
| Executable gate | Both real binaries paired with a real beacon host, with no Bun on PATH | scripts/verify-beacon-executable.ts and scripts/beacon-host.ts |
| CI and release | One reusable workflow for both | .github/workflows/beacon-build.yml, test.yml and release-please.yml |
| Rollback | KANNA_BEACON_BUILD=jit | scripts/install-beacon.sh |
| Measurement | Interleaved rounds and shuffled paired latency | scripts/perf/beacon-bench.ts and scripts/perf/samples.ts |

## Enforcement Surfaces

| Surface | Behavior | Evidence |
| --- | --- | --- |
| build-beacon.ts | Fails when the executable is not the requested kind | Building with Bun 1.3.11 exits 1 and leaves no file |
| build-beacon.test.ts | Pins the targets, asset names and compiler flags of each kind | bun run test scripts/build-beacon.test.ts |
| release-please-workflow.test.ts | Pins that uploads wait for every platform's build and gate | bun run test scripts/release-please-workflow.test.ts |
| verify:beacon | Pairing, every request, a 9 MB transfer each way, crash recovery, and self-update from either kind | bun run verify:beacon |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Keep JIT canonical and publish the ahead-of-time build as an opt-in asset | Nobody would run it, so the experimental build would gain no evidence. The switch stays a one-line choice in the release job if review prefers it |
| Let the updater remember which kind it was installed as | It changes the self-update security boundary for a fallback that is meant to be temporary |
| Fall back to JIT when the ahead-of-time compile fails | It hides the failure behind a name that promises an ahead-of-time build |
| Compile the server ahead of time now | It starts about seven times faster and idles at under half the memory in a probe, but plugins break and there is no channel that ships it |
| Add `--trim` in the same change | It removes a further 18 to 27 MB with no measured loss, but it is a second variable; it stays a separate follow-up |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| The experimental compiler miscompiles a path the gate does not drive | A JIT build of the same version ships beside it, and the gate drives every request type on every platform | verify:beacon on five runners |
| Automatic updates carry the new build to every paired machine at the next release | The pull request stays a draft until the owner accepts the rollout; one machine rolls back with the installer, and all of them with a reverting release | The fallback build section of the beacon guide |
| On a busy Linux arm64 machine a warm search over many files is slower than a JIT build on the same Bun | It stays faster than the build it replaces. The time is in asynchronous file reads, not in the regular expression | The measurements in the pull request |
| One failing runner withholds beacon binaries from the release | The npm publish does not wait for it, a beacon reports the missing asset and retries, and the failed job can be run again | release-please-workflow.test.ts |

## Verification

| Check | Result |
| --- | --- |
| bun run test, bun run check, bun run check:arch | pass |
| verify:beacon on macOS arm64 and x64, Linux x64 and arm64, Windows x64 | pass |
| A released v1.130.1 beacon updates itself to the ahead-of-time build | pass, on macOS arm64 |

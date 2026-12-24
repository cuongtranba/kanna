---
id: adr-20261224-leftover-agent-processes-and-startup-secrets
c3-seal: 03fd4eaf9a9fabcf83e93702d6494539f4939ae9d496a34cb8279a5fdb4e6d5c
title: leftover-agent-processes-and-startup-secrets
type: adr
goal: 'Let the server survive what a host does to it: bound the memory of processes that an agent leaves running, start even when a Codex session file disappears during the scan, and keep the app password and the tunnel token out of the process list.'
status: done
date: "2026-12-24"
---

## Goal

Let the server survive what a host does to it: bound the memory of processes that an agent leaves running, start even when a Codex session file disappears during the scan, and keep the app password and the tunnel token out of the process list.

## Context

On 2026-12-24 the host ran out of memory and panicked. Three Vitest workers from a mutation run had been orphaned when a script timeout killed only their parent, and they grew to about 120 GB over twelve hours. The child-process reading walks the tree below the server pid, so a process whose agent has exited was reparented away and no log line or gauge showed it. RSS would also have hidden it: macOS leaves compressed pages out of RSS, and one process with a 2.6 GB footprint read 44 MB. After the reboot the first start failed with ENOENT, because Codex replaced a session file with a compressed one between the directory listing and the stat. The same investigation showed the password and the tunnel token as plain arguments in ps output.

## Decision

The vitals sampler keeps the pid and start time of every process it has seen below a claude or codex child. One that is still alive after it has left the server's tree is a leftover, measured by footprint (proc_pid_rusage on macOS, VmRSS plus VmSwap on Linux). A guard stops the largest leftovers, SIGTERM first and SIGKILL on the next sample, only while their total is above KANNA_LEFTOVER_MEMORY_LIMIT_MB, by default a quarter of host memory. A process of a live agent is never touched, so a heavy but supervised test run stays the agent's business. The start time guards against a reused pid. Discovery treats a session file that is gone as absent. The CLI accepts --password-file and --cloudflared-token-file, and the token reaches cloudflared through its own TUNNEL_TOKEN variable.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - named only to complete the top-down descent | c3-0#n3@v1:sha256:c9f10a833b3e499d1329f9637c65ac8e7c7b9f78b6210e91ff3f44b8d31e38bc | none |
| c3-2 | container | N.A - named only to complete the top-down descent | c3-2#n13382@v1:sha256:87984e312939cc03eed326c220cafc5c1bc82c40e789678100477a162a4901ce | none |
| c3-234 | component | The sampler reports leftovers and the server hands each sample to the guard | c3-234#n15289@v1:sha256:c4d3955a93137d5984c045a43e56f9a78c23a175352806f68d4f844ae2e3f648 | Sampler, metric constant and init rows updated; guard row added |
| c3-214 | component | A session file that vanishes during the scan is skipped | c3-214#n14213@v1:sha256:f83c1dc06397dc60184a54127c53241e66a7a241886cae4d3358b357417ae113 | Discovery projection row updated |
| c3-218 | component | The tunnel token moves from arguments to the environment | c3-218#n14405@v1:sha256:93c099477f9972b0cdb81938986645db9d18431e5a986501c6cf9f87efbfa85f | startTunnel row updated |
| c3-201 | component | Two flags read a secret from a file | c3-201#n13502@v1:sha256:192c9376fa90dfb2072f63b673c309281856c4e4356093a9d42ba20f5537e0b1 | CLI row updated |

## Compliance Refs

| Ref | Why required | Evidence | Action |
| --- | --- | --- | --- |
| ref-side-effect-adapter | The guard signals processes, reads /proc and calls libproc | ref-side-effect-adapter#n16880@v1:sha256:d97da3a35cbbfc743202e4b37a53c5ae837c6f8c802bdd22685991e0bfe439ee | comply: the decision is pure in leftover-process-guard.ts, the signals and reads are in adapter files |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Stop every process as soon as its agent exits | An agent may leave a dev server running on purpose, and a small leftover harms nobody |
| Limit the memory of live agents too | Killing a test run under an agent looks like a flaky failure to that agent, and the choice of parallelism belongs to the run |
| Read the footprint from top | One call costs about a second of CPU, on every sample |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| A reused pid makes the guard stop a stranger | The start time must match within two seconds, or the pid is forgotten | bun run test src/server/process-vitals.test.ts |
| Processes seen before a server restart are not known to the new server | Accepted: the tracker is in memory, and the wiki names the limit | wiki guides/ops/self-host.md |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/process-vitals.test.ts src/server/process-vitals-sampler.adapter.test.ts src/server/leftover-process-guard.test.ts | pass |
| bun run test src/server/discovery.test.ts src/server/share.test.ts src/server/cli-runtime.test.ts | pass |

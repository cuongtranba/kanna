---
id: adr-20261224-browser-specs-in-ci
c3-seal: fb1e04324d3f38f6451dc66bcfda9d2aeda7d293d2d7251b658b94ef65434555
title: browser-specs-in-ci
type: adr
goal: Run every Playwright spec in CI and let each browser-spec server bind a port the OS picks, so that no agent has to run the whole suite on the shared development host.
status: done
date: "2026-12-24"
---

## Goal

Run every Playwright spec in CI and let each browser-spec server bind a port the OS picks, so that no agent has to run the whole suite on the shared development host.

## Context

The specs ran only on demand, all of them bound port 3299, and CI said nothing about them. Agents in parallel worktrees blocked each other (18 port failures in 19 sessions) and spent up to 76 minutes per session on browser runs, on a host loaded enough to make timing specs fail.

## Decision

The browser job in .github/workflows/test.yml runs the suite in shards on every push. The harness starts the server on port 0 and reads the port it prints, which needs no check-then-bind step. Locally an agent runs only the unit suites and specs its change can break. A host-wide lock around port 3299 was the alternative; it would have kept the queue.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| ref-colocated-bun-test | N.A - ref standard | Its Choice section said the specs run on demand | ref-colocated-bun-test#n17076@v1:sha256:b94a5145bb5e07c3d2d4077dd956c4197fb67bc65385d2419006b3427a1b7cd9 | Text only; the pattern it sets is unchanged |
| rule-colocated-bun-test | N.A - rule standard | Its Scope section said the same | rule-colocated-bun-test#n17255@v1:sha256:0caa33c881b3be9e4b0a209cece17b36debb268295967de191abb4bdeb96db2b | Text only; the rule is unchanged |

## Verification

| Check | Result |
| --- | --- |
| browser job on the pull request | every shard passes |
| two Playwright runs and a visual run started together | no port conflict |

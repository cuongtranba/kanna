---
id: adr-20261224-visual-on-pr-e2e-on-main
c3-seal: 2d86f1acbc6c9fbdad5a4b8d97eb3761c55cda0240fe4aefd7f3f23c52ab9fe9
title: visual-on-pr-e2e-on-main
type: adr
goal: Run the pixel-exact visual comparison on every pull request, and run the Playwright specs only after a merge to main, where a failure blocks neither a merge nor a release.
status: done
date: "2026-12-24"
---

## Goal

Run the pixel-exact visual comparison on every pull request, and run the Playwright specs only after a merge to main, where a failure blocks neither a merge nor a release.

## Context

adr-20261224-browser-specs-in-ci put the Playwright suite in the Test workflow on every push, and left the visual suite out of CI. Within days 55 of the 70 visual baselines were stale on main, because nothing compared them.

## Decision

Two workflows carry the two suites. .github/workflows/visual.yml runs test:visual on pull requests, on a runner pinned to macOS 26, the release the baselines were rendered on; it reproduced all of them with zero mismatched pixels, so no second baseline set is needed. .github/workflows/e2e.yml runs the Playwright shards on pushes to main. It is a workflow of its own so that a red spec stays visible on its badge without turning the Test workflow red. Marking the job continue-on-error was the alternative; it would have shown a red suite as green.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| ref-colocated-bun-test | N.A - ref standard | Its Choice section names the CI job that runs the specs | ref-colocated-bun-test#n17199@v1:sha256:2e371e7b64b8b01e8fd164866ff22dedeabece983593c7c67fca4eae468b5956 | Text only; the pattern it sets is unchanged |
| rule-colocated-bun-test | N.A - rule standard | Its Scope section names the same job | rule-colocated-bun-test#n17378@v1:sha256:537f5afa61d7373f82d05041a636c9725959b54bb5ae5bdc851802f2dbf15bda | Text only; the rule is unchanged |

## Verification

| Check | Result |
| --- | --- |
| Visual workflow on the pull request | 134 tests pass on macos-26 |
| E2E workflow | starts on the merge to main, not on the pull request |

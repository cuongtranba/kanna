---
id: adr-20261224-visual-on-pr-e2e-on-main
c3-seal: 6c9ea0d5fcf2d6a6181111d788191d9c85f7edd885a97cae85b2929b3dfddbd0
title: visual-on-pr-e2e-on-main
type: adr
goal: Run the pixel-exact visual comparison on every pull request, and run the Playwright specs only after a merge to main, where a failure blocks neither a merge nor a release.
status: accepted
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
| ref-colocated-bun-test | N.A - ref standard | Its Choice section names the CI job that runs the specs | ref-colocated-bun-test#n17092@v1:sha256:b94a5145bb5e07c3d2d4077dd956c4197fb67bc65385d2419006b3427a1b7cd9 | Text only; the pattern it sets is unchanged |
| rule-colocated-bun-test | N.A - rule standard | Its Scope section names the same job | rule-colocated-bun-test#n17271@v1:sha256:0caa33c881b3be9e4b0a209cece17b36debb268295967de191abb4bdeb96db2b | Text only; the rule is unchanged |

## Verification

| Check | Result |
| --- | --- |
| Visual workflow on the pull request | 134 tests pass on macos-26 |
| E2E workflow | starts on the merge to main, not on the pull request |

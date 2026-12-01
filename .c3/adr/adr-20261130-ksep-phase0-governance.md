---
id: adr-20261130-ksep-phase0-governance
c3-seal: e5b4c86523cc8ab4e1ac55ee78e36bc6e0029bf20a42a8768f7d6e1be1f12285
title: ksep-phase0-governance
type: adr
goal: 'Govern KSEP, the Kanna Self-Evolution Protocol, before any of it runs: two native cron jobs that research Kanna and propose changes to it through GitHub issues and pull requests. Phase 0 adds the constitution, the KSEP skill with its prompts and cron specifications, CODEOWNERS as the protected-path list, a ksep-guard workflow for KSEP pull requests, a main-protection ruleset and five ksep labels, and records the permission-boundary tests that decide what must exist before a job is armed.'
status: proposed
date: "2026-11-30"
---

## Goal

Govern KSEP, the Kanna Self-Evolution Protocol, before any of it runs: two native cron jobs that research Kanna and propose changes to it through GitHub issues and pull requests. Phase 0 adds the constitution, the KSEP skill with its prompts and cron specifications, CODEOWNERS as the protected-path list, a ksep-guard workflow for KSEP pull requests, a main-protection ruleset and five ksep labels, and records the permission-boundary tests that decide what must exist before a job is armed.

## Context

Kanna already has the pieces KSEP needs: cron with skip-and-record overlap, GitHub issues and the github-issue skill, CI and the architecture ratchets, C3, and a perf-alert workflow that files issues. Main had no branch protection and no rulesets, the repository had no CODEOWNERS, and unattended Claude sessions run in bypassPermissions with the owner's credentials, connectors and network. A scripted fake model endpoint showed that project deny rules hold for file tools, shell writes into protected paths, subagents and the cron and loop tools, but not for shell writes elsewhere, the owner's gh login through sh -c, or egress; that project sandbox settings fix the first two but ignore strictAllowlist; and that claude.ai connectors can be turned off only from the process environment or the SDK settings option.

## Decision

Reuse instead of build. KSEP state lives in GitHub labels and comments, the schedule in Kanna's cron log, the prompts in the ksep skill, and the rules on the wiki page reference/ksep. CODEOWNERS is the single list of protected paths: ksep-guard reads it from the base commit and fails any pull request from a KSEP identity or a ksep/ branch that touches one, deletes a test, comes from a fork, or lacks the owner's approval on its head commit; every other pull request passes untouched. The main-protection ruleset requires a pull request and a green test check for everyone but the owner, and blocks force-push and deletion. A probe on a throwaway branch showed that a restrict-updates rule makes the owner's plain gh pr merge fail, so approval and update restrictions stay off the ruleset and merge separation comes from ksep-guard plus the KSEP identity's permissions. KSEP runs in its own Kanna inside three OrbStack containers: Kanna on an internal network with no route out, an allowlist egress proxy, and a token service that alone holds the GitHub app keys. Its claude.ai connectors are off. From 2026-12-01 the research job files issues and the implementation job opens pull requests for owner-ready and low-risk research issues; the owner merges every one.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-233 | component | KSEP jobs are ordinary cron jobs; the cron code is reused unchanged and listed as a protected path | c3-233#n14305@v1:sha256:2477ebe06fb7d868ad917a936d83f7f091fbb0155be64d1bece73cef5c4f9951 "Run armed cron jobs: dispatch `/cron` commands into durable events, keep" | No code change; a later change that adds a per-job sandbox profile reviews this component |
| c3-236 | component | the ratchets are a KSEP gate and a protected path a KSEP pull request may not change | c3-236#n14466@v1:sha256:050c21a941cd7fd5d1788e9041884f42f536f5218bfc784524367b91808c75fc "Hold every structural-defect population in the codebase at or below a recorded pin, so a pull request that makes a filed architecture issue worse fails CI inste" | No code change; pins stay owner-only |

## Compliance Refs

| Ref | Why required | Evidence | Action |
| --- | --- | --- | --- |
| ref-event-sourcing | cron-scheduler keeps its state on the event log | ref-event-sourcing#n15876@v1:sha256:1ff5f5fcbeeb85e1ccfe24b3e3e63babaec81436d2a50381b8e0b560132fd0aa "Every state mutation is first captured as an immutable event appended to a JSONL log; system state is derived by replay + periodic snapshot compaction." | N.A - this ADR changes no code; a later KSEP code change reviews it |
| ref-cqrs-read-models | cron-scheduler projects read models | ref-cqrs-read-models#n15843@v1:sha256:768802027896fc8c9ebd415cf63483f64e0c5f2f4bc10f21079a8f7d51c38dcd "Separate write path (event log) from read path (derived views) so subscribers consume fast snapshots without replaying the log." | N.A - this ADR changes no code; a later KSEP code change reviews it |
| ref-side-effect-adapter | architecture-budget scans the tree through adapters | ref-side-effect-adapter#n15974@v1:sha256:d97da3a35cbbfc743202e4b37a53c5ae837c6f8c802bdd22685991e0bfe439ee "Keep every `node:fs`, `node:child_process`, `node:http`/`https`, `bun:sqlite`/`better-sqlite3`/`pg`, and `Bun.spawn`/`Bun.$`/`Bun.file`/`Bun.serve`/`Bun.Termina" | N.A - this ADR changes no code; a later KSEP code change reviews it |
| ref-strong-typing | architecture-budget code is typed to this ref | ref-strong-typing#n16013@v1:sha256:390cd8fee6d22c17530c1b9551d02cbd40ea33c56574b7ebc313f21961a707af "No any / untyped shapes at boundaries — everything that crosses client↔server, provider↔coordinator, or log↔read-model is a named type in src/shared or the owni" | N.A - this ADR changes no code; a later KSEP code change reviews it |

## Compliance Rules

| Rule | Why required | Evidence | Action |
| --- | --- | --- | --- |
| rule-colocated-bun-test | both reused components keep colocated tests | rule-colocated-bun-test#n16145@v1:sha256:48dcb9602c7cfb6e2a8b3933fc13f87f51f51520d2d99aaa9ab9569233ccff2b "Every Kanna test must sit next to the file under test, share its basename, import from" | N.A - this ADR changes no code; a later KSEP code change reviews it |
| rule-strong-typing | cron-scheduler values cross the log and read-model boundary | rule-strong-typing#n16207@v1:sha256:7e110467821b764c655f13db69c1331592e23c71af38ac5825037c97b15ea180 "All values crossing a Kanna boundary (client↔server WebSocket envelopes, JSONL events↔read-models, provider adapter↔agent coordinator, shared module exports) mu" | N.A - this ADR changes no code; a later KSEP code change reviews it |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Require one approving review and restrict updates in the ruleset | The probe showed the owner's plain gh pr merge then fails, which breaks the owner's merge flow |
| A KSEP scheduler, queue or database | Cron, labels and comments already hold the state for one job on one host |
| Project deny rules as the security boundary | Phase 0 tests showed they leave egress, the owner's gh login and claude.ai connectors reachable |

## Verification

| Check | Result |
| --- | --- |
| Scripted-endpoint permission tests, configurations deny-only, project sandbox, sandbox with strictAllowlist in project settings, sandbox through the SDK settings option | results recorded on the reference/ksep wiki page |
| ksep-guard script against 13 canned pull requests | 13 of 13 behave as intended |
| actionlint .github/workflows/ksep-guard.yml | no findings |
| gh api repos/cuongtranba/kanna/rules/branches/main | deletion, non_fast_forward, pull_request, required_status_checks test |

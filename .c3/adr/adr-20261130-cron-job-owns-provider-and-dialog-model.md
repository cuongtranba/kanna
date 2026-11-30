---
id: adr-20261130-cron-job-owns-provider-and-dialog-model
c3-seal: 5cbea475dab2fd5218b5c30f17de1a3ce84c3c7b11ff1e14ac355271c55a4d1a
title: cron-job-owns-provider-and-dialog-model
type: adr
goal: Let the cron Edit dialog choose the model and effort a job runs on, and make a cron job own the provider its model belongs to, so a stored model always fires on the provider it was picked for.
status: done
date: "2026-11-30"
---

## Goal

Let the cron Edit dialog choose the model and effort a job runs on, and make a cron job own the provider its model belongs to, so a stored model always fires on the provider it was picked for.

## Context

`cron.update` already accepted `model` and `modelOptions`, but the Edit dialog (`CronJobEditDialog`) only edited instruction, schedule and mode, so changing a job's model needed the `/cron update` grammar. A job also stored no provider: `fireCronJob` passed the arming chat's provider at fire time, and a chat whose provider was still null fell back to Claude in `resolveProvider`. A job armed as the first message of a chat whose composer was on Codex therefore recorded a Codex model id and fired on Claude, where `normalizeServerModel` silently replaced it with the default. The dialog also had no way to know which provider's models to list.

## Decision

`CronJobSnapshot` and `CronJobPatch` gain `provider`, and `cron_armed` and `cron_updated` carry it. A typed `/cron` arm records the provider that resolved for the arming turn together with its model, and an update keeps `patch.provider ?? job.provider`. `cronJobRunProvider(job, chatProvider)` in `src/shared/cron/types.ts` is the one answer to which provider a job runs on: the job's own provider, else the chat's, else `FALLBACK_AGENT_PROVIDER`, the constant `resolveProvider` now uses as well. `fireCronJob` passes that provider whenever the job has a model. The chat snapshot and the global cron rows stamp every job with that provider, so the client never recomputes it. The Edit dialog adds a Model section that reuses `ChatPreferenceControls` with the provider read-only, seeded from the job's model and options over the provider defaults; its patch carries `provider`, `model` and per-provider `modelOptions` only when the model or an option changed. Storing the provider on the job was chosen over reading the chat's provider in the dialog because the chat's provider can be null until the first run, and only the job knows which provider its model id names.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-233 | component | arm records provider with model; cron\_updated keeps it; fire and snapshots resolve the run provider through cronJobRunProvider | c3-233#n14281@v1:sha256:b8afa811d58b5a58745b943e1a945e881ee4b2adf7b5230a1db47c82aee5e189 | Purpose states the stored provider and the one run-provider resolver |
| c3-120 | component | the Edit dialog gains a model and effort picker for the job's provider | c3-120#n12199@v1:sha256:75b3b146f4f223ff004bbda54a07863832f327022bc37cbfdbba3c810f2bd1df | Purpose names the Edit dialog and its model section |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/cron src/shared/cron src/client/app/CronJobEditDialog.test.tsx | a job armed on codex fires on codex when the chat has no provider; arming records provider with model; choosing a model in the dialog sends it with the job's provider |
| bun run check | exits 0 |

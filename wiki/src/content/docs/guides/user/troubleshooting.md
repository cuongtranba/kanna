---
title: Troubleshooting
description: When things go wrong.
---

## My container or server lost all its chats on restart

Almost certainly `KANNA_HOME`, which is not a real variable. The data directory is
always `$HOME/.kanna`, so set `HOME` instead; see [Docker](/guides/ops/docker/) and
[Self-host basics](/guides/ops/self-host/#persistence).

## A token stopped being used and never came back

Check its status in **Settings → Providers**. A token marked `error` is skipped
**permanently** — unlike `limited`, it does not heal on its own. Hover the status to
read the error, fix the cause (usually a revoked or mistyped credential), then click
**Disable** and **Enable** on its row. See [OAuth Pool Admin](/guides/ops/oauth-pool-admin/#status-states).

## The chat is stuck on a rate-limited token

Kanna moves a limited chat to another eligible token by itself. If it did not, the
pool has nothing eligible: every other token is limited, in error, disabled or at
its concurrency cap. Add a token, raise the cap, or accept the card in the chat that
offers to continue at the reset. See
[Rotation behaviour](/guides/ops/oauth-pool-admin/#rotation-behaviour).

## A chat is compacting way earlier than the 1M window should

Claude compacts at its **auto-compact window**, which on **Auto** can be smaller
than the model's maximum. Pick a larger size in
**Settings → Providers → "Auto-compact window"**; it applies to new sessions
([Providers & Models](/features/providers-models/#auto-compact-window)).

The other cause is a model running on 200k. If you added an entry in
**Settings → Models** with the same id as a built-in, check that **Offer the 1M
context window** is still on. Kanna logs a warning when the requested window is not
available for the model.

## My loop stopped waking up

A loop wakes on the previous iteration finishing, so a failed or interrupted
turn can leave nothing to wake it. Sending a message also disarms it. Ask the agent
to resume it. The plan is in the chat's task list, shown in the **Progress** card in
the chat footer (titled **Tasks** once the loop is disarmed), so nothing is lost. See
[Loops](/features/loops/#stopping-and-resuming).

## A cron job keeps reporting skips

A run is a whole agent turn, so a schedule faster than the work takes will spend
most ticks skipping. Consecutive skips collapse into one card with a count. Pick
a cadence with the work in mind — see
[Cron Jobs](/features/cron-jobs/#sub-minute-schedules).

## "Maximum update depth exceeded" in the browser

React error #185 — usually a store selector returning a fresh reference on every
call (an inline `?? []`). Please file a bug with the chat URL.

## Self-update fails under pm2

The default strategy needs no pm2 config. If you set `KANNA_RELOADER=pm2` you must
also set `KANNA_REPO_DIR`, or startup fails outright. See
[Self-update](/guides/ops/self-update/#pm2-mode-git-checkout).

## Mobile keyboard pushes content off-screen

Known iOS quirk. Kanna keeps input text at 16px or larger to prevent zoom and
`overscroll-behavior-y: contain` to prevent pull-to-refresh. If you still see
issues, report with the iOS version.

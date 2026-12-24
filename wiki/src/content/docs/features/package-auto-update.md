---
title: Package Auto-Update
description: How Kanna detects and applies updates for installed skills, Claude Code plugins, and Codex plugins.
---

Kanna can detect when your installed packages are out of date and optionally apply updates automatically, keeping your agent environment current without manual intervention.

This page is about packages for the agents. Plugins that add UI to Kanna itself are [Kanna plugins](/features/plugins/).

## What it manages

Three kinds of packages are tracked. Kanna keeps no list of its own; the upstream tools are the source of truth:

| Kind | Source of truth | Updated via |
| --- | --- | --- |
| **Skills** | `~/.agents/.skill-lock.json`, or `$XDG_STATE_HOME/skills/.skill-lock.json` when `XDG_STATE_HOME` is set | `npx skills update` |
| **Claude Code plugins** | `claude plugin list --json`, or `~/.claude/plugins/installed_plugins.json` when that command fails | Claude Code plugin CLI |
| **Codex plugins** | `codex plugin list --json` | `codex` CLI |

## How update checks work

Background checking runs **every 24 hours** by default, and the interval is clamped to between 1 hour and 30 days. The first check comes one interval after Kanna starts. What Kanna compares depends on the kind:

- **Skills:** the folder hash in the lock file against the same folder in the skill's GitHub repository.
- **Claude Code plugins:** the installed commit against the latest one in the marketplace.
- **Codex plugins:** what `codex plugin list` reports as available.

To check at any time, use **Check** in **Settings → Skills** or **Refresh** in **Settings → Plugins**. Both work when background checking is off.

### Update availability states

| State | Meaning |
| --- | --- |
| `up_to_date` | Local revision matches latest |
| `outdated` | A newer revision is available |
| `unknown` | The check failed (network error, GitHub rate-limit) |

**`unknown` is not the same as `up_to_date`.** When a check fails, Kanna cannot determine whether an update exists. The UI shows an **Unknown** pill so you know to try again rather than assuming everything is current.

## Updating by hand

An outdated package has an **Update** button on its row, and **Settings → Skills** has **Update all** when any skill is outdated.

A skill pinned to a tag or branch shows **Re-pin to \<tag\>** instead when a newer tag exists, because updating it means replacing the pin. Pinned skills are left out of **Update all** and of auto-update.

## Enabling auto-update

By default Kanna only *tells* you an update exists. Auto-update is opt-in, and it has no switch in Settings: stop Kanna, edit `packageUpdates` in `~/.kanna/data/settings.json`, and start it again. A running server overwrites edits to that file.

```json
{
  "packageUpdates": {
    "autoApply": true,
    "autoApplyKinds": ["skill"]
  }
}
```

| Key | Default | Meaning |
| --- | --- | --- |
| `checkEnabled` | `true` | Check in the background |
| `checkIntervalMs` | `86400000` | Time between background checks |
| `autoApply` | `false` | Apply updates after a check |
| `autoApplyKinds` | `[]` | Which kinds to apply: `skill`, `claude-plugin`, `codex-plugin` |

Auto-update defers when any chat is active — Kanna will not run update CLIs while a conversation is in flight, since that could interfere with running tools.

## How applies work

Updates are applied **one at a time**, in sequence, and auto-update applies at most 5 packages after each check. An apply that takes longer than 120 seconds is stopped and counts as a failure.

A package that fails to auto-apply is tried again no sooner than 10 minutes later, then 20 minutes later. After 3 failures in a row, auto-update skips it until Kanna restarts.

## Codex binary path

Checking and updating Codex plugins calls the `codex` CLI. If yours is not at `~/.local/bin/codex`, set the `CODEX_BINARY_PATH` environment variable to the correct path before starting Kanna.

# KSEP cron specifications

Neither job is armed. Arming needs the owner's go for the phase and a KSEP
project whose `.claude/settings.local.json` carries the deny rules and sandbox
listed in the constitution. Both lines below were checked with
`validate_cron` only.

## Jobs

| Job | Line | Mode | Model |
| --- | --- | --- | --- |
| Research | `/cron KSEP research run: follow .claude/skills/ksep/references/research.md from origin/main spawn 0 2 * * *` | spawn | pinned when armed; a Claude SDK path model with Code Mode allowed |
| Implementation | `/cron KSEP implementation run: follow .claude/skills/ksep/references/implement.md from origin/main spawn */30 * * * *` | spawn | pinned when armed |

`0 2 * * *` fires at 02:00 in the server's local time zone (`next-fire.ts` passes
no zone to `CronTime`). The current host is UTC+07:00, so this is 02:00
Asia/Ho_Chi_Minh. Moving Kanna to a host in another zone moves the run.

## Budgets and what enforces them

| Budget | Value | Enforced by | Status |
| --- | --- | --- | --- |
| Concurrent runs per job | 1 | cron skip-and-record overlap guard (`fire.ts`) | enforced |
| Issues per implementation fire | 1 | prompt | prompt only |
| Drafts per research fire | 3 | prompt | prompt only |
| Retries within a fire | 0 | prompt | prompt only |
| Turns, wall-clock time, tokens per fire | not set | nothing: cron sets no `maxTurns`, timeout or token cap | gap |
| Model spend | shared subscription | the provider's own limits | gap: the owner's Claude weekly limit was exhausted during Phase 0 testing |

The empty-backlog check is not deterministic: every fire starts a model turn
(`fire.ts` always enqueues the instruction). On a 30-minute schedule that is 48
turns a day even with no eligible issue. Start at `0 */2 * * *` and shorten only
when issues wait.

## Kill switch, in order

1. `/cron pause <jobId>` or `/cron remove <jobId>`, or the remote MCP tools
   `pause_cron_job` and `remove_cron_job`. This stops future fires only.
2. Stop the running chat. This ends the current fire as `cancelled`.
3. Revoke the KSEP bot identity's token or uninstall its app. This works even
   when Kanna itself is down.

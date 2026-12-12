# KSEP cron specifications

Both jobs are armed only in the `ksep-kanna` container's own Kanna, never in the
owner's Kanna, and only with the owner's go for the phase. Both are armed from
2026-12-01: research for Phase 1b, implementation for Phase 2.

## Jobs

| Job | Line | Mode | Model |
| --- | --- | --- | --- |
| Research | `/cron KSEP research run: follow .claude/skills/ksep/references/research.md from origin/main spawn 0 5,12,17 * * *` | spawn | `claude-opus-5-5`, high |
| Implementation | `/cron KSEP implementation run: follow .claude/skills/ksep/references/implement.md from origin/main spawn 0 6,13,19 * * *` | spawn | `claude-opus-5-5`, high |

`0 5,12,17 * * *` fires at 05:00, 12:00 and 17:00 in the server's local time zone
(`next-fire.ts` passes no zone to `CronTime`). The container sets
`TZ=Asia/Ho_Chi_Minh`; the first fire comes after the Claude quota resets at 04:00.
Each research fire is followed by an implementation fire (06:00, 13:00, 19:00).

## Budgets and what enforces them

| Budget | Value | Enforced by | Status |
| --- | --- | --- | --- |
| Concurrent runs per job | 1 | cron skip-and-record overlap guard (`fire.ts`) | enforced |
| Issues per implementation fire | 1 | prompt | prompt only |
| Research fires per day | 3 | the cron schedule | enforced |
| Drafts per research fire | 3 | prompt | prompt only |
| Open unreviewed KSEP pull requests | 3 | implementation precondition | prompt only |
| Retries within a fire | 0 | prompt | prompt only |
| Turns, wall-clock time, tokens per fire | not set | nothing: cron sets no `maxTurns`, timeout or token cap | gap |
| Model spend | shared subscription | the provider's own limits | gap: the owner's Claude weekly limit was exhausted during Phase 0 testing |

The empty-backlog check is not deterministic: every fire starts a model turn
(`fire.ts` always enqueues the instruction). On a 30-minute schedule that is 48
turns a day even with no eligible issue. The implementation job therefore runs an
hour or two after each research fire: at 06:00, 13:00 and 19:00. A run waits while
three KSEP pull requests are unreviewed, so at most three pull requests wait for the
owner at any time and at most three are opened a day.

## Kill switch, in order

1. `/cron pause <jobId>` or `/cron remove <jobId>`, or the remote MCP tools
   `pause_cron_job` and `remove_cron_job`. This stops future fires only.
2. Stop the running chat. This ends the current fire as `cancelled`.
3. `docker stop ksep-kanna`, or uninstall the KSEP apps on GitHub. Either works
   even when the container's Kanna does not respond.

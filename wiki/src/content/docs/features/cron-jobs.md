---
title: Cron Jobs
description: Schedule an instruction to run on a recurring schedule — in the same chat with fresh context each cycle, or in a brand-new chat per run.
---

`/cron` arms a **scheduled instruction** on a chat. Kanna owns the timer, so the
job keeps firing across server restarts, and every run is recorded in the chat
you armed it from.

```
/cron check CI and report failures inline every 5m
/cron write the daily standup summary spawn 0 9 * * 1-5
```

## The two run modes

Every job picks one, and the difference is where the work happens.

| Mode | Where each run executes | What the arming chat becomes |
| --- | --- | --- |
| `inline` | The arming chat itself | A **monitoring view** — context is cleared before every run |
| `spawn` | A brand-new chat per run, in the same project | A **dashboard** — one run card per fire, with a link and live status |

**`inline`** is for a recurring check you want to watch in one place. Kanna
clears the chat's context before *every* cycle (the `/clear` machinery), so the
agent starts fresh each time and the chat never accumulates history. That means
anything you discussed in the chat by hand is wiped on the next fire — the
arming card says so. The chat's task list is cleared with it, so each run starts
with an empty list instead of inheriting the finished tasks of every earlier
run. The one exception is a chat with an armed [loop](/features/loops/): its
task list is the loop's plan, so a cron fire leaves it alone.

**`spawn`** is for work that deserves its own thread. Each fire creates a chat
in the arming chat's project and runs the instruction there; the arming chat
collects a run card showing the trigger time, the instruction, a link to the
spawned chat, and a status pill that goes **Running → Completed / Failed** live.

## Command grammar

```
/cron <instruction> <inline|spawn> <schedule>   arm a job
/cron list                                      show this chat's jobs
/cron remove <id>                               disarm one job
/cron pause <id>                                stop firing, keep the job
/cron resume <id>                               start firing again
/cron update <id> <schedule|mode|instruction|model|effort|time_budget> <value>   change one field in place
/cron                                           usage help
```

The instruction **needs no quotes**. Kanna anchors on the last `inline` /
`spawn` token in the line, so everything before it is the instruction verbatim
and everything after is the schedule. If your instruction genuinely ends with
the word "inline" or "spawn", wrap it in double quotes:

```
/cron "audit everything inline" spawn @weekly
```

A chat can hold **any number of jobs**, each with its own id, schedule, and mode.

A job armed with a typed `/cron` remembers the provider and model of its chat, and
every run starts on that model: the chat itself for `inline`, the new chat for
`spawn`. A job the agent armed for you stores no model, so an `inline` run uses the
chat's model and a `spawn` run the provider default until you choose one. While a
chat has an unpaused job, its composer's model picker is locked.

## Editing a job

Change a job's instruction, mode, schedule, model or effort with `/cron update`,
the pencil button on a job row, or the model's `update_cron` tool. The job keeps
its id, its run history and its pause state.

The pencil button's dialog has a **Model** section with the same model, effort,
context-window and run-environment pickers as the chat composer. It lists the
models of the provider the job runs on, which it shows but does not let you change.

## Where a job runs

A job runs in the [run environment](/features/run-environments/) of its chat
until you choose one for the job in the pencil dialog. The picker appears once
more than one environment is enabled, and offers Claude cloud only to a job
that runs on Claude Code. An `inline` job with its own environment moves its
chat to that environment before each run, so the chat stays there afterwards. A
`spawn` job starts each new chat in the job's environment, or in the arming
chat's when the job has none. A job row names the environment it runs in beside
its model. An environment that was later disabled or deleted falls back to the
default one.

`/cron update <id> model <modelId>` switches the model every later run starts
on, and `/cron update <id> effort <low|medium|high|xhigh|max>` sets the Claude
reasoning effort for those runs. An effort change merges into the job's stored
model options, so it keeps the context window the job already has. The
`cron.update` command takes the same two settings as `model` and `modelOptions`
(the shape `chat.send` takes) and rejects a patch that carries any key it does
not know, at the top level or inside `modelOptions`, rather than acknowledging
it and changing nothing.

You can edit a job **while a run is in flight**. The run in progress finishes
with the instruction and mode it started with; the change applies from the
next fire, and a new schedule re-times that next fire straight away.

## Time budget

A job can carry a wall-clock budget for each run, from 1 to 10,080 whole minutes.
Set it with `/cron update <id> time_budget <minutes>`, the **Time budget** field in
the pencil dialog, or the model's `update_cron` tool; `off` (or an empty field)
removes it. A job with no budget of its own uses the project's
[unattended time budget](/guides/user/harness-profile/#the-profile), which is unset
by default. A run with a budget is told so in its unattended note, and Kanna
cancels the turn when the budget is spent. The run is recorded as failed with
the `time_budget` reason, not a generic error.

## Schedules

Four syntaxes, all accepted anywhere a schedule is expected:

| Syntax | Example | Meaning |
| --- | --- | --- |
| 5-field cron | `*/15 9-17 * * 1-5` | Every 15 min, 9am–5pm, weekdays |
| 6-field cron | `*/30 * * * * *` | Every 30 seconds — the extra field is a **leading second** |
| Shortcut | `@hourly` `@daily` `@weekly` `@monthly` | Top of the hour / midnight / Sunday / the 1st |
| Interval | `every 30s` `every 5m` `every 2h` | Every N seconds, minutes, or hours from the moment you armed it |

Cron fields support `*`, `N`, `N-M`, `*/S`, `N-M/S`, comma lists, and month /
weekday names (`jan`, `mon`). Day-of-month and day-of-week follow the standard
vixie rule: when **both** are restricted the day matches if **either** matches.

### Sub-minute schedules

There is **no minimum cadence**: `every 1s` and `* * * * * *` both arm. What
bounds a fast job is not a rule but reality — a run is a whole agent turn, so
a job scheduled every 5 seconds against work that takes 20 will spend most of
its ticks skipping.

Those skips are recorded, not hidden, but **consecutive skips collapse into one
card** carrying how many ticks it stands for (`Cron runs skipped 9× — chat was
busy`). Without that, a fast job would bury its own output under skip notices.
A slow job is unaffected: an isolated skip is still reported the moment it
happens.

Pick a cadence with the work in mind. If each run takes 20 seconds, `every 30s`
gets you every run; `every 2s` gets you the same runs plus a lot of skips.

:::note
`every 5m` and `*/5 * * * *` are not the same thing. The interval form anchors
at **arm time** — arm at 10:02 and it fires at 10:07, 10:12, and so on. The cron
form snaps to the **clock** — `*/5` fires at :00, :05, :10 regardless of when
you armed it. Pick the interval form for polling, the cron form for wall-clock
appointments.
:::

Schedules run on **server-local time**. Per-job timezones are not supported.

## Validation catches mistakes before anything arms

A mistyped schedule is never sent to the model as a prompt. Any line starting
with `/cron` is intercepted, and an invalid one produces an error card showing
**the line you typed** and naming the exact problem — plus a **complete,
ready-to-send corrected command** you can copy whenever the fix is unambiguous:

| You typed | Kanna says | It suggests |
| --- | --- | --- |
| `/cron check ci spwan @daily` | unknown mode "spwan" | `/cron check ci spawn @daily` |
| `/cron check ci inline every 5min` | interval unit "min" is not valid — use `s`, `m`, or `h` | `/cron check ci inline every 5m` |
| `/cron nightly build spawn 0 3 * *` | cron schedule has 4 fields, expected 5 or 6 | `/cron nightly build spawn 0 3 * * *` |
| `/cron nightly build spawn 0 3` | cron schedule has 2 fields, expected 5 or 6 | `/cron nightly build spawn 0 3 * * *` |
| `/cron check ci inline 0 9 * * 8` | day-of-week field "8" is out of range 0-7 | — (ambiguous, no guess) |

Nothing arms until the command is valid.

### After you arm a job, the agent confirms it

When a typed `/cron` arms, the agent shows you the schedule, the instruction, the
mode and the next runs, and asks you to **Confirm**, **Change schedule**,
**Change instruction** or **Disarm**; describe any other change in your own words.
The job is already live while the question waits, so an unanswered question leaves
it armed. Set `KANNA_CRON_CONFIRM=disabled` to turn the question off.

### When Kanna can't fix it, the agent does

Some mistakes have no mechanical answer. `9am every day` is English where a
schedule belongs, and a line with neither a mode nor a readable schedule says too
little to correct. Rather than leave you re-typing, Kanna hands those lines to the
agent, which repairs and schedules the job, or asks what you meant:

```
You     /cron check CI inline 9am every day

        ⚠ Invalid /cron command
          /cron check CI inline 9am every day
          cron schedule has 3 fields, expected 5 (…) or 6 with a leading second

Claude  "9am every day" is `0 9 * * *` in cron. Scheduling that.
        ✅ Cron armed — cron-a1b2c3, every day at 09:00, next run tomorrow 09:00
```

Where your intent is genuinely ambiguous the agent asks first and schedules
your answer instead of guessing. It steps in **only** where Kanna had no
suggestion of its own, so every copy-a-fix case above stays instant and costs
nothing. Set `KANNA_CRON_REPAIR=disabled` to turn it off.

A schedule that parses but can never occur — `/cron report inline 0 0 30 2 *`,
February 30th — is refused at arm time and goes to the agent the same way.

## When a run would overlap

If a scheduled fire arrives while the previous run is still going, Kanna
**skips that tick and says so** in the chat — it never queues runs up behind a
slow one. In `inline` mode a busy chat (you're mid-turn, or a question is
waiting) also skips, and so does a chat still waiting on background work.

Skips are visible one-liners, so a job that keeps missing its window is obvious
rather than silent. A streak shares one line and a count, reported about once a
minute.

## Restarts and missed fires

Jobs are durable: they're recorded on the chat's event log and re-armed when the
server starts. Fires that were **missed while the server was down are skipped,
not replayed** — Kanna appends a single notice per job saying how many were
missed and arms the next future occurrence. A restart never triggers a burst of
catch-up runs.

Deleting a chat disarms its jobs. Chats spawned by a `spawn` job are ordinary
chats and survive independently.

## Managing jobs

Three surfaces, all doing the same thing:

- **The chat footer panel** — every armed job on the current chat with its
  humanized schedule, mode, a live next-fire countdown, last run status, and
  pause / resume / remove buttons.
- **`/cron list|pause|remove|resume`** — the same operations typed.
- **The global Cron jobs page** (**Automations** in the sidebar, then **Cron
  jobs**, or `/cron` in the address bar): every job across **all** projects
  and chats, grouped by project, with links into each job's chat and the same
  controls. The **Automations** page shows how many jobs are armed and paused.

A [board card](/features/boards/) linked to a chat with an armed, unpaused job
counts down to its next run.

## Cron jobs vs. loops

Cron fires on the **clock**, whether or not there is progress to make, and stops
when you stop it. To repeat until a goal is met, use a
[loop](/features/loops/#loops-versus-cron).

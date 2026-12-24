---
title: Performance Alerts
description: How a fleet performance regression opens a GitHub issue, and how to change or arm a rule.
---

Kanna installs export OTel metrics to a shared collector. When one of those
metrics breaches a threshold, an alert opens a GitHub issue on
`cuongtranba/kanna` labelled `performance` + `agent-fix`, carrying the firing
query, the affected hosts, and the code hints needed to start on a fix. Whether
the issue closes itself when the alert resolves [depends on the rule](#ticket-behaviour).

```
Kanna installs ─OTLP→ collector → Prometheus → Grafana alert rule
                                                     │ webhook
                                                     ▼
                          GitHub repository_dispatch → perf-alert workflow → issue
```

Telemetry export is a user-facing setting (**Settings → General → Telemetry
Tracing**, on by default). An install with it turned off contributes nothing here.

## The rules

| Rule | Fires when | Armed |
| --- | --- | --- |
| `KannaMemoryPressure` | RSS averages over 90% of that install's own memory ceiling for 25 minutes | yes |
| `KannaSubagentFailureRate` | Over 30% of subagent runs fail across a 6-hour window with at least 10 runs | yes |
| `KannaMemoryGrowthPerInstall` | One install's average RSS is 30%+ above what the same install averaged 3 days earlier, and at least 256 MiB | paused |
| `KannaTurnLatencyHigh` | p95 end-to-end turn duration exceeds a placeholder 10 minutes over at least 20 turns | paused |
| `KannaTurnLatencyGrowthPerInstall` | One install's p95 turn latency is 50%+ above what the same install measured 3 days earlier, over at least 50 turns | paused |

Three rules ship **paused**, because no baseline has been measured for them and any
threshold would be a guess. Each carries a `baselineNote` saying what to measure
first. Arming one is a single flag.

### A threshold is per install, never fleet-wide

Installs differ by an order of magnitude in RAM, CPU and transcript corpus, so
a number that is alarming on one machine is unremarkable on another. Two
consequences shape every memory and latency rule here.

**The memory ceiling is computed per install, not hardcoded.** Each install
exports `kanna_process_memory_ceiling_bytes` — 80% of the machine's own RAM, or
pm2's 2 GiB restart clamp when it runs under pm2 and that is lower — plus
`kanna_process_rss_ratio`, its RSS as a fraction of that ceiling. The alert
reads the ratio, so a 4 GB laptop trips earlier than a 64 GB workstation, and
an install running without pm2 is judged against its real limit
rather than a clamp that does not apply to it. The division happens in-process
deliberately: a PromQL join between two gauges returns nothing on any label
mismatch, and every rule treats no-data as healthy, so a broken join would
disable the alert silently.

**A growth rule compares an install against its own past**, via a 3-day
`offset` on the same `job`. Comparing releases against each other across
different installs cannot work — an install upgrades on its own schedule, so
the ratio ends up measuring whose computer is bigger. The predecessor rule did
exactly that, dividing each release's fleet-average RSS by the *lightest*
install reporting, and filed one ticket per release with recorded ratios of
4.83x and 13.66x that were hardware differences rather than code.

A growth rule therefore also fires on genuine workload growth — a user opening
a much larger project. Confirm the install's `service_version` changed inside
the window before reading one as a release regression.

## Changing a rule

Rules are code, in `src/ops/alerting/rules.ts`. Edit the spec — query,
threshold, `for`, summary, runbook, `codeHints` — then apply:

```bash
bun run scripts/grafana-alerts.ts --dry-run   # prints payloads, token redacted
bun run scripts/grafana-alerts.ts             # applies
```

Applying is idempotent: rules are keyed by uid, the contact point by name, and
the notification route is *merged* into the existing policy rather than
replacing it. Required env: `KANNA_GRAFANA_PASSWORD` and
`KANNA_GITHUB_DISPATCH_TOKEN` (a GitHub token allowed to POST repository
dispatches). Optional: `KANNA_GRAFANA_URL`, `KANNA_GRAFANA_USER`,
`KANNA_GITHUB_REPO`, `KANNA_PROM_DATASOURCE_UID`.

The test suite gates the two ways a rule can fail silently: a query naming a
metric Kanna does not export (it would select no series and never fire), and a
dispatch event name that no workflow listens for (GitHub accepts it and nothing
happens).

## The workflow must be on the default branch

`repository_dispatch` only triggers a workflow that already exists on the
repository's **default branch**. A dispatch sent while `perf-alert.yml` lives
only on a feature branch is accepted by GitHub with `204 No Content` and then
runs nothing — there is no error anywhere to notice.

This fails safe: alerts firing before the workflow merges are silent no-ops, and
Grafana re-notifies on its repeat interval, so the first notification after the
merge opens the ticket.

## Why one ticket, not ten

The memory rules and `KannaTurnLatencyGrowthPerInstall` evaluate per install, so
their ticket names every affected host. `KannaSubagentFailureRate` and
`KannaTurnLatencyHigh` aggregate by release, so theirs cannot name one. Either
way, notifications group by rule **and release**. Ten laptops breaching the same
threshold on the same version is one regression, and a fix targets the release.

Installs older than 1.38.0 report no version at all; those group under
`@unversioned`.

## Ticket behaviour

Each rule has a `ticketScope` in `rules.ts`:

| Scope | Rules | Marker in the issue body | When the alert resolves |
| --- | --- | --- | --- |
| `release` | The two `…GrowthPerInstall` rules | `<!-- kanna-alert:<rule>@<version> -->` | The issue closes with a comment |
| `condition` | `KannaMemoryPressure`, `KannaSubagentFailureRate`, `KannaTurnLatencyHigh` | `<!-- kanna-alert:<rule> -->` | The issue stays open until a human closes it |

- Deduplicated by that marker, so a condition rule has one issue across releases.
- A repeat firing comments rather than opening a second issue, and only if the
  issue has been quiet for 6 hours.
- Firing again after the issue closed **reopens that issue** with a comment,
  for up to 7 days after it closed, so a rule that hovers near its threshold
  does not file a ticket per flap. Past 7 days the breach is treated as a new episode and gets a new issue.
- At most 10 open `performance` issues; past that, creation is skipped. Closing
  and reopening are never blocked by the cap — a reopen is bounded by the rules
  already ticketed, so it cannot be a runaway-creation path.

### Muting a rule

**Close the issue as _not planned_** (GitHub's "Close as not planned", and
likewise "Close as duplicate"). Nothing will reopen it, and no new ticket is
filed under its marker, even after 7 days.

For a `release` rule the marker carries the version, so this mutes that release
only: a regression in a later release files its own ticket. Use it when the fix
has already shipped and the install still reporting is simply out of date.
For a `condition` rule it mutes the rule for good.

Closing normally (**Close as completed**) leaves the issue reopenable, which is
what you want while the cause is still live.

## Metrics behind the rules

| Metric | What it measures |
| --- | --- |
| `kanna_process_rss_bytes` | Resident memory of the server process |
| `kanna_process_rss_ratio` | RSS as a fraction of this install's own memory ceiling |
| `kanna_process_memory_ceiling_bytes` | 80% of the machine's RAM, or 2 GiB under pm2 when that is lower |
| `kanna_host_memory_total_bytes` | Total RAM of the machine the install runs on |
| `kanna_turn_duration_ms` | End-to-end wall clock of one chat turn, spawn included; a failed turn also carries `failure_kind` |
| `kanna_subagent_run_duration_ms` | End-to-end wall clock of one delegated subagent run |
| `kanna_subagent_run_finished_total` | Subagent runs, labelled by outcome |
| `kanna_turn_tokens_total` | Tokens billed for a chat turn, labelled by `provider`, `model` and `kind` |
| `kanna_turn_cost_usd_total` | What the provider said a turn cost, labelled by `provider` and `model` |
| `kanna_subagent_tokens_total` | Tokens billed for a delegated subagent run, labelled by `provider` and `kind` |
| `kanna_tool_call_duration_ms` | Wall clock of one agent tool call, labelled by `provider`, `scope`, `tool` and `outcome` |

All carry `service_name` (`kanna-<machine name>`) and, from 1.38.0,
`service_version`.

No rule queries the three token metrics yet — they are exported so a spend
question can be answered at all, and a threshold for "too much" is a policy
choice nobody has made. A rule may name only a metric in
`EXPORTED_PROM_METRICS` (`src/ops/alerting/rules.ts`), which is longer than
this table.

### Reading the token metrics

The `kind` values **partition** the billed tokens (`input` is the non-cached
remainder, because a provider's `inputTokens` already includes its cache
reads), so `sum` is the billable total and `sum by (kind)` splits it without
double-counting:

```promql
sort_desc(sum by (job) (increase(kanna_turn_tokens_total[24h])))
sum by (job, kind) (increase(kanna_turn_tokens_total[24h]))
```

A loop's per-iteration cost is a **subagent run, not a chat turn**, so a loop
that looks idle in `kanna_turn_tokens_total` shows up in
`kanna_subagent_tokens_total`. Check both before concluding an install is quiet.

**A missing series means unknown, never zero.** A turn that ended without a
result entry reports no usage, and not every provider reports a price — so
`kanna_turn_cost_usd_total` is deliberately sparser than the token counters.
Derive spend from tokens and your own rates when the cost is absent.

### Reading why turns fail

A failed turn's `failure_kind` is one of `rate_limit`, `auth`,
`provider_unavailable`, `provider_rejected`, `context`,
`session_unresumable`, `oauth_pool_unavailable`, `stream_ended`,
`process_exit`, `disk_full`, `empty_result` (the provider reported an error
with no text) or `other`. Finished and cancelled turns carry no
`failure_kind`. The raw error message never leaves the machine; read it in the
chat's transcript.

```promql
sort_desc(sum by (failure_kind, model) (increase(kanna_turn_duration_ms_count{outcome="failed"}[7d])))
```

### Reading tool calls

`kanna_tool_call_duration_ms` records one point per tool call an agent makes,
in a chat (`scope="chat"`) or a delegated subagent (`scope="subagent"`).
`tool` is the tool's kind (`bash`, `edit_file`, `read_file`, `unknown_tool` and so on); a call to
Kanna's own MCP server keeps its name (`mcp__kanna__arm_cron`), and a call to
any other MCP server is labelled `mcp`, so your server and tool names stay on
your machine. `outcome` is `ok`, `error`, or `unfinished` when the turn
ended before the tool returned. The duration includes any time the call waited
for your approval.

```promql
sort_desc(sum by (tool, outcome) (increase(kanna_tool_call_duration_ms_count[7d])))
histogram_quantile(0.95, sum by (tool, le) (rate(kanna_tool_call_duration_ms_bucket[1d])))
```

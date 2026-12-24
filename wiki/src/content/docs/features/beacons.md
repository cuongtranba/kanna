---
title: Beacons
description: Pair another machine you own, so the agent can read, search, run and move files there inside limits you set.
---

A chat's own tools act on the machine that runs Kanna. When you reach Kanna
through a tunnel from a laptop or a phone, the files you care about often live
on a different computer, and before beacons you had to upload each one by hand.

A **beacon** closes that gap. It is a small companion program you install on a
machine **you own**. It dials out to your Kanna server, so it opens no inbound
port and works from behind NAT. Once you pair it, the agent can work on that
machine's files, and optionally run commands there, through a fixed set of
tools and only inside the scope you grant.

A beacon is **not remote control**. It does nothing until you pair it, Kanna's
file tools reach only the folders you grant, commands stay off until you allow
them, every action is recorded, and you can revoke it at any time.

Setup, step by step, is in the [Beacons user guide](/guides/user/beacons/).
This page explains what a beacon gives the agent and how it is kept safe.

## What the agent can do

A paired beacon gives the main agent ten tools. All but `beacon_list` name the
beacon they act on, so one chat can work across several machines.

| Tool | What it does |
| --- | --- |
| `beacon_list` | Lists your paired machines with their label, short name, `@beacon/` handle, OS, and whether each is online and enabled. Reads metadata only. |
| `beacon_read` | Reads a window of a text file, so a large file can be paged through. |
| `beacon_stat` | Returns a path's size, kind and modification time without reading it. |
| `beacon_glob` | Lists the paths that match a glob pattern. |
| `beacon_grep` | Searches file contents under a folder and returns the matching lines. |
| `beacon_fetch` | Reads a whole file, binary included, in checksummed chunks. |
| `beacon_exec` | Runs one command with arguments, with no shell, and returns its exit code and output. |
| `beacon_script` | Runs a multi-line script. The approval prompt shows its full body. |
| `beacon_pull` | Copies one file from the beacon into the chat's project, streamed straight to disk. |
| `beacon_push` | Copies one project file onto the beacon, into a folder you allowed writes to. |

With `beacon_pull` and `beacon_push` the file never passes through the model:
see [Moving files](/guides/user/beacons/#moving-files).

### Naming a machine in a message

Type `@beacon/` in the composer to pick a machine, for example
`@beacon/office-mac run uname`. The agent then knows which machine you mean and
skips the `beacon_list` lookup. [Naming a machine](/guides/user/beacons/#naming-a-machine)
explains where the handle comes from. The mention grants nothing: every call is
still weighed against that machine's scope. Providers that do not get the beacon
tools, such as Codex, receive your text unchanged.

A **subagent** gets the tools only when **Beacon tools** is ticked in that
subagent's settings. It is off by default, so delegating work does not widen who
can reach your machines unless you choose it.

## How it stays safe

Every beacon call passes two independent checks, one on each side of the
connection.

1. **Kanna decides before anything is sent.** Each call is weighed against that
   machine's scope and gets one of three verdicts: *allow* (inside what you
   pre-approved), *ask* (allowed, but not pre-approved, so an approval prompt
   appears in the chat), or *deny* (outside the scope, refused without asking).
   A disabled or offline beacon is refused outright.
2. **The beacon checks again on the machine.** It resolves every path to its
   real location, so a symbolic link cannot reach past your folders, and it
   refuses to run anything at all while running commands is turned off.

Scope is **default-deny**: on a freshly paired machine the agent can read
nothing, write nothing and run nothing until you widen it. The folder lists
limit the file tools only. Once running commands is on, a command or script runs
with your account's permissions on that machine and is not confined to those
folders. [Grant scope](/guides/user/beacons/#grant-scope) explains each setting
and the one-time consent behind turning off approval prompts.

A machine handles two requests at a time. A command or script stops after 30
seconds or 1 MB of output, and the agent sees at most the first 100 KB of it.

The rest of the trust model:

- **A Kanna password is required.** Without one, pairing is refused and every
  beacon connection is rejected, because whoever can sign into Kanna can use
  your beacons.
- **No shared secret.** Pairing uses a one-time code that expires after five
  minutes and stores a private key on the machine. From then on the beacon
  proves who it is by signing a challenge from the server.
- **A beacon cannot widen its own scope.** Kanna stores the grant. A change
  made on the machine, in the app, is checked by Kanna before it applies, and
  only Kanna can add write folders or always-allowed commands.
- **Updates come only from the official release.** Kanna tells a beacon to
  update, but never sends it a download address or a file. See
  [Updating](/guides/user/beacons/#updating).
- **Every action leaves a record.** Each call shows in the chat transcript,
  and the Kanna Beacon app keeps a local record of what Kanna read and ran on
  that computer.

## Three ways to run one

| Build | For |
| --- | --- |
| **Kanna Beacon app** | Macs with Apple silicon, and 64-bit Windows 10 or later: a small window plus a tray icon, with no terminal needed. |
| **`kanna-beacon` CLI** | Linux, Intel Macs, servers and scripts: one binary for macOS, Linux or Windows, with `pair`, `run` and `version`. |
| **Windows 7 beacon** | Windows 7 and 8.1: a tray and a command-line build of the same protocol. |

All three share one identity per machine (`~/.kanna-beacon`), so pair with only
one of them. Each beacon keeps itself on the same version as your Kanna.

## Where to go next

- [Beacons user guide](/guides/user/beacons/): install, pair, grant scope, move
  files, update, revoke, and troubleshoot.
- [Security](/features/security-sandboxing/): how approvals work across all of
  Kanna's tools.
- [Env vars](/reference/env-vars/): the `KANNA_BEACON_*` variables a beacon
  reads on its own machine.
